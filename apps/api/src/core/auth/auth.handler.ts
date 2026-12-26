import { PayloadTooLargeException } from "@nestjs/common";
import type { Auth } from "./better-auth";

const MAX_AUTH_BYTES = 64 * 1024;

// Better Auth consumes the raw stream before the application's JSON parser can limit it.
export function boundedAuth(auth: Pick<Auth, "handler">): Auth["handler"] {
  return async (request) => {
    if (!request.body) return auth.handler(request);
    if (Number(request.headers.get("content-length")) > MAX_AUTH_BYTES)
      throw new PayloadTooLargeException();

    const reader = request.body.getReader();
    const bytes = new Uint8Array(MAX_AUTH_BYTES);
    let length = 0;
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        if (length + value.byteLength > MAX_AUTH_BYTES)
          throw new PayloadTooLargeException();
        bytes.set(value, length);
        length += value.byteLength;
      }
    } finally {
      reader.releaseLock();
    }
    return auth.handler(
      new Request(request.url, {
        method: request.method,
        headers: request.headers,
        signal: request.signal,
        body: bytes.subarray(0, length),
      }),
    );
  };
}
