import { Controller, Get } from "@nestjs/common";
import { Public } from "./core/auth/session.guard";

@Controller()
export class AppController {
  @Get("health")
  @Public()
  health() {
    return { status: "ok" };
  }
}
