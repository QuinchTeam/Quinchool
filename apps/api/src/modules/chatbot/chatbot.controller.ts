import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpException,
  Param,
  Patch,
  Post,
  UnprocessableEntityException,
} from "@nestjs/common";
import { Quota } from "../../core/http/rate-limit.guard";

import { UserId } from "../../core/auth/session.guard";
import { toHttpException } from "../../core/http/exception.filter";
import {
  chatIdSchema,
  type ChatbotRequest,
  chatbotRequestSchema,
  type ChatTitle,
  chatTitleSchema,
  type DismissAction,
  dismissActionSchema,
  type ToolAction,
  toolActionSchema,
} from "./chatbot.contract";
import { type ChatTurn, ChatService } from "./chat.service";
import { ToolExecutionError } from "./tools/tool.types";

@Controller("chatbot")
export class ChatbotController {
  constructor(private readonly chats: ChatService) {}

  @Get("chats")
  list(@UserId() userId: string) {
    return this.chats.list(userId);
  }

  @Get("chats/:id")
  getChat(
    @UserId() userId: string,
    @Param("id", { schema: chatIdSchema }) id: string,
  ) {
    return this.chats.getChat(userId, id);
  }

  @Patch("chats/:id")
  rename(
    @UserId() userId: string,
    @Param("id", { schema: chatIdSchema }) id: string,
    @Body({ schema: chatTitleSchema }) body: ChatTitle,
  ) {
    return this.chats.rename(userId, id, body.title);
  }

  @Delete("chats/:id")
  @HttpCode(204)
  remove(
    @UserId() userId: string,
    @Param("id", { schema: chatIdSchema }) id: string,
  ) {
    return this.chats.remove(userId, id);
  }

  @Post("messages")
  @Quota("AI_LIMIT")
  async respond(
    @UserId() userId: string,
    @Body({ schema: chatbotRequestSchema }) body: ChatbotRequest,
  ): Promise<ChatTurn> {
    try {
      return await this.chats.send(userId, body);
    } catch (error) {
      throw toHttpError(error, {
        code: "CHAT_REPLY_FAILED",
        message: "The assistant could not respond. Try again.",
      });
    }
  }

  @Post("action-confirmations")
  @Quota("AI_LIMIT")
  async runAction(
    @UserId() userId: string,
    @Body({ schema: toolActionSchema }) body: ToolAction,
  ): Promise<ChatTurn> {
    try {
      return await this.chats.confirmAction(userId, body);
    } catch (error) {
      throw toHttpError(error, {
        code: "ACTION_FAILED",
        message: "That change could not be saved. Try again.",
      });
    }
  }

  @Post("action-dismissals")
  @HttpCode(204)
  dismissAction(
    @UserId() userId: string,
    @Body({ schema: dismissActionSchema }) body: DismissAction,
  ) {
    return this.chats.dismissAction(userId, body);
  }
}

function toHttpError(
  error: unknown,
  fallback: { code: string; message: string },
): HttpException {
  if (error instanceof ToolExecutionError) {
    return new UnprocessableEntityException({
      code: "TOOL_EXECUTION_FAILED",
      message: error.message,
    });
  }

  return toHttpException(error, fallback);
}
