import {
  BadRequestException,
  Controller,
  FileTypeValidator,
  Get,
  NotFoundException,
  Param,
  Put,
  Res,
  UnsupportedMediaTypeException,
  UploadedFile,
  UseInterceptors,
} from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import type { Response } from "express";

import { Public, UserId } from "../../core/auth/session.guard";
import {
  AVATAR_MAX_BYTES,
  type AvatarParams,
  avatarParamsSchema,
  type AvatarUpload,
  isAvatarType,
} from "./profile.contract";
import { ProfileService } from "./profile.service";

@Controller("profile")
export class ProfileController {
  constructor(private readonly profile: ProfileService) {}

  // multer rejects bodies over the limit with 413 before this runs.
  @Put("avatar")
  @UseInterceptors(
    FileInterceptor("file", {
      limits: { fileSize: AVATAR_MAX_BYTES, files: 1, fields: 0 },
    }),
  )
  async replaceAvatar(
    @UserId() userId: string,
    @UploadedFile() file: Express.Multer.File | undefined,
  ): Promise<AvatarUpload> {
    if (!file) {
      throw new BadRequestException({
        code: "FILE_REQUIRED",
        message: "Choose an image to upload.",
      });
    }
    const { mimetype } = file;
    if (
      !isAvatarType(mimetype) ||
      !(await new FileTypeValidator({ fileType: mimetype }).isValid(file))
    ) {
      throw new UnsupportedMediaTypeException({
        code: "UNSUPPORTED_IMAGE_TYPE",
        message: "Use a JPG, PNG, WebP, or GIF image.",
      });
    }

    return {
      image: await this.profile.replaceAvatar(userId, {
        buffer: file.buffer,
        mimetype,
      }),
    };
  }

  // Cross-site image requests can omit the session cookie, so public avatars use random filenames.
  @Get("avatars/:userId/:fileName")
  @Public()
  async getAvatar(
    @Param({ schema: avatarParamsSchema }) params: AvatarParams,
    @Res() response: Response,
  ): Promise<void> {
    const object = await this.profile.getAvatar(params.userId, params.fileName);
    if (!object) {
      throw new NotFoundException({
        code: "AVATAR_NOT_FOUND",
        message: "Avatar not found",
      });
    }

    response.set({
      "Content-Type": object.contentType,
      "Cross-Origin-Resource-Policy": "cross-origin",
      // Each upload gets a new file name, so a cached copy is never stale.
      "Cache-Control": "public, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
    });
    object.body.pipe(response);
  }
}
