"use client";

import { useEffect } from "react";
import { Button } from "@/shared/components/ui/button";
import {
  captureOperationError,
  pageDomain,
} from "@/shared/observability/operation";

export default function GlobalError({
  error,
  retry,
}: {
  error: Error & { digest?: string };
  retry: () => void;
}) {
  useEffect(
    () =>
      captureOperationError(
        `${pageDomain(window.location.pathname)}.layout`,
        error,
      ),
    [error],
  );
  return (
    <html lang="en">
      <body>
        <h2>Something went wrong.</h2>
        <Button type="button" onClick={retry}>
          Try again
        </Button>
      </body>
    </html>
  );
}
