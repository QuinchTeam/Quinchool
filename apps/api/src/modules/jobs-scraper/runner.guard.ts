import {
  applyDecorators,
  type CanActivate,
  createParamDecorator,
  type ExecutionContext,
  Injectable,
  UnauthorizedException,
  UseGuards,
} from "@nestjs/common";
import { observeDomain } from "@quinchool/observability/server";
import type { Request } from "express";
import { Public } from "../../core/auth/session.guard";
import type { RunnerDevice } from "./runner.contract";
import { RunnerService } from "./runner.service";

type RunnerRequest = Request & { device?: RunnerDevice };

@Injectable()
export class RunnerGuard implements CanActivate {
  constructor(private readonly runners: RunnerService) {}

  async canActivate(context: ExecutionContext) {
    const request = context.switchToHttp().getRequest<RunnerRequest>();
    const header = request.headers.authorization;
    if (!header || !/^Bearer [a-f0-9]{64}$/.test(header))
      throw new UnauthorizedException();
    request.device = await observeDomain("auth.runner", () =>
      this.runners.authenticate(header.slice(7)),
    );
    return true;
  }
}

export function RunnerAuth() {
  return applyDecorators(Public(), UseGuards(RunnerGuard));
}

export const Device = createParamDecorator(
  (_data: unknown, context: ExecutionContext) => {
    const { device } = context.switchToHttp().getRequest<RunnerRequest>();
    if (!device) throw new UnauthorizedException();
    return device;
  },
);
