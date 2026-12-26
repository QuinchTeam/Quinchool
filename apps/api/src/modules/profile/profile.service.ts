import { Injectable } from "@nestjs/common";
import { randomUUID } from "node:crypto";

import { env } from "../../core/config/env";
import { ProfileRepository } from "./profile.repository";
import { domainLog, observeDomain } from "@quinchool/observability/server";
import {
  deleteObject,
  getObject,
  putObject,
} from "../../shared/clients/storage/storage-client";
import { AVATAR_TYPES, avatarKey, type AvatarType } from "./profile.contract";

// The bucket stays private: user.image points at our own GET route, which streams the object.
const AVATAR_URL_PREFIX = `${env.BETTER_AUTH_URL}/profile/avatars/`;

@Injectable()
export class ProfileService {
  constructor(private readonly repository: ProfileRepository) {}

  getAvatar(userId: string, fileName: string) {
    return observeDomain("profile.avatar.load", () =>
      getObject(avatarKey(userId, fileName)),
    );
  }

  async replaceAvatar(
    userId: string,
    file: { buffer: Buffer; mimetype: AvatarType },
  ): Promise<string> {
    // A fresh name per upload lets the GET route cache forever without serving stale images.
    const fileName = `${randomUUID()}.${AVATAR_TYPES[file.mimetype]}`;
    await observeDomain("profile.avatar.store", () =>
      putObject(avatarKey(userId, fileName), file.buffer, file.mimetype),
    );

    const image = `${AVATAR_URL_PREFIX}${userId}/${fileName}`;
    const previous = await observeDomain("profile.avatar.commit", () =>
      this.repository.replaceImage(userId, image),
    );
    await this.deleteAvatar(userId, previous);

    return image;
  }

  // The new avatar is already committed when cleanup runs.
  private async deleteAvatar(
    ownerId: string,
    imageUrl: string | null,
  ): Promise<void> {
    if (!imageUrl?.startsWith(AVATAR_URL_PREFIX)) return;
    const [userId, fileName] = imageUrl
      .slice(AVATAR_URL_PREFIX.length)
      .split("/");
    if (userId !== ownerId || !fileName) return;

    await deleteObject(avatarKey(userId, fileName)).catch((error: unknown) => {
      domainLog("warn", "avatar.delete_failed", {
        domain: "profile",
        errorType: error instanceof Error ? error.name : typeof error,
      });
    });
  }
}
