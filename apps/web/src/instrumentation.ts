import { isAbortedConnectionError } from "./lib/errors/is-aborted-connection-error";

export function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    if (process.env.NODE_ENV === "development") {
      process.setUncaughtExceptionCaptureCallback((error) => {
        if (isAbortedConnectionError(error)) {
          return;
        }

        process.setUncaughtExceptionCaptureCallback(null);
        throw error;
      });
    }
  }
}
