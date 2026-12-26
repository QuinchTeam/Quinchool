import {
  type CanActivate,
  createParamDecorator,
  type ExecutionContext,
  Inject,
  Injectable,
  UnauthorizedException,
} from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { observeDomain, recordRoute } from "@quinchool/observability/server";
import { fromNodeHeaders } from "better-auth/node";
import type { Request } from "express";

import { AUTH, type Auth } from "./better-auth";

export type SessionRequest = Request & { userId?: string };

export const Public = Reflector.createDecorator<void, boolean>({
  transform: () => true,
});

@Injectable()
export class SessionGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    @Inject(AUTH) private readonly auth: Auth,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<SessionRequest>();
    recordRoute(request.method, request.route?.path);
    if (this.reflector.get(Public, context.getHandler())) return true;
    if (!request.headers.cookie) {
      throw new UnauthorizedException({
        code: "UNAUTHENTICATED",
        message: "Sign in to continue.",
      });
    }
    const session = await observeDomain("auth.session", () =>
      this.auth.api.getSession({
        headers: fromNodeHeaders(request.headers),
        query: { disableRefresh: true, disableCookieCache: true },
      }),
    );
    if (!session) {
      throw new UnauthorizedException({
        code: "SESSION_EXPIRED",
        message: "Your session expired. Sign in again.",
      });
    }
    request.userId = session.user.id;
    return true;
  }
}

// Only routes protected by SessionGuard have a resolved user ID.
export const UserId = createParamDecorator(
  (_data: unknown, context: ExecutionContext): string => {
    const { userId } = context.switchToHttp().getRequest<SessionRequest>();
    if (!userId) throw new UnauthorizedException();
    return userId;
  },
);
