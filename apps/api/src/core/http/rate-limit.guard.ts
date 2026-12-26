import {
  type CanActivate,
  type ExecutionContext,
  HttpException,
  HttpStatus,
  Injectable,
} from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import type { RequestHandler, Response } from "express";
import type { SessionRequest } from "../auth/session.guard";

const limits = {
  API_LIMIT: 240,
  AUTH_LIMIT: 12,
  AI_LIMIT: 30,
  SCAN_LIMIT: 6,
  TELEMETRY_LIMIT: 120,
  PUBLIC_TELEMETRY_LIMIT: 20,
};
type Policy = keyof typeof limits;
export type RateLimitBindings = Record<
  Policy,
  { limit(input: { key: string }): Promise<{ success: boolean }> }
>;
export const Quota = Reflector.createDecorator<Exclude<Policy, "API_LIMIT">>();

@Injectable()
export class RateLimitGuard implements CanActivate {
  private bindings?: RateLimitBindings;
  private readonly windows = new Map<
    string,
    { count: number; until: number }
  >();

  constructor(private readonly reflector: Reflector) {}

  bind(bindings: RateLimitBindings) {
    for (const name of Object.keys(limits) as Policy[]) {
      if (!bindings[name]?.limit)
        throw new Error(`Missing rate limiter: ${name}`);
    }
    this.bindings = bindings;
  }

  readonly middleware: RequestHandler = async (request, response, next) => {
    response.setHeader("Cache-Control", "private, no-store");
    // Only the Worker edge can vouch for CF-Connecting-IP.
    const ip = this.bindings
      ? request.get("cf-connecting-ip")
      : request.socket.remoteAddress;
    request.headers["x-quinchool-client-ip"] = ip ?? "unknown";
    if (request.path !== "/health") {
      await this.check("API_LIMIT", ip ?? "unknown", response);
    }
    next();
  };

  readonly auth: RequestHandler = async (request, response, next) => {
    if (request.method !== "GET" && request.method !== "HEAD") {
      await this.check(
        "AUTH_LIMIT",
        request.get("x-quinchool-client-ip") ?? "unknown",
        response,
      );
    }
    next();
  };

  async canActivate(context: ExecutionContext) {
    const policy = this.reflector.get(Quota, context.getHandler());
    if (policy) {
      const http = context.switchToHttp();
      const request = http.getRequest<SessionRequest>();
      const key =
        request.userId ?? request.get("x-quinchool-client-ip") ?? "unknown";
      await this.check(policy, key, http.getResponse<Response>());
    }
    return true;
  }

  private async check(policy: Policy, key: string, response: Response) {
    const allowed = this.bindings
      ? (await this.bindings[policy].limit({ key })).success
      : this.consumeLocal(policy, key);
    if (!allowed) {
      response.setHeader("Retry-After", "60");
      const code = policy.endsWith("TELEMETRY_LIMIT")
        ? "TELEMETRY_RATE_LIMITED"
        : "RATE_LIMITED";
      throw new HttpException(
        { code, message: "Too many requests. Try again in a minute." },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
  }

  private consumeLocal(policy: Policy, key: string) {
    const now = Date.now();
    const id = `${policy}:${key}`;
    let window = this.windows.get(id);
    if (!window || window.until <= now) {
      for (const [name, entry] of this.windows) {
        if (entry.until > now) break;
        this.windows.delete(name);
      }
      if (this.windows.size >= 4096) return false;
      window = { count: 0, until: now + 60_000 };
      this.windows.set(id, window);
    }
    return ++window.count <= limits[policy];
  }
}
