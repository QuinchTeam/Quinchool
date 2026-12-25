import { apiUrl, readApiData, withCredentials } from "@/shared/clients/http";
import { apiFetch, observeOperation } from "@/shared/observability/operation";

import { AVATAR_ACCEPT, AVATAR_MAX_BYTES } from "../constants/avatar";

export function uploadAvatar(file: File) {
  return observeOperation("profile.avatar.upload", async () => {
    if (!AVATAR_ACCEPT.split(",").includes(file.type)) {
      throw new Error("Use a JPG, PNG, WebP, or GIF image.");
    }
    if (file.size > AVATAR_MAX_BYTES) {
      throw new Error("Images must be 2 MB or smaller.");
    }

    const body = new FormData();
    body.append("file", file);
    // No Content-Type header: the browser sets the multipart boundary.
    const response = await apiFetch(apiUrl("/profile/avatar"), {
      ...withCredentials,
      method: "PUT",
      body,
    });

    return readApiData<{ image: string }>(
      response,
      "The photo could not be uploaded.",
    );
  });
}
