"use client";

import {
  RouteErrorActions,
  RouteErrorHeader,
  type RouteErrorProps,
} from "@/shared/components/feedback/route-error";
import { Empty } from "@/shared/components/ui/empty";

export default function Error({ error, retry }: RouteErrorProps) {
  return (
    <main
      role="alert"
      className="flex min-h-full w-full items-center justify-center p-6"
    >
      <Empty className="max-w-md border border-dashed border-destructive/30 bg-destructive/5">
        <RouteErrorHeader error={error} />
        <RouteErrorActions retry={retry} />
      </Empty>
    </main>
  );
}
