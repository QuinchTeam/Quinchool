"use client";

import { ArrowClockwiseIcon } from "@phosphor-icons/react/dist/ssr/ArrowClockwise";
import { HouseIcon } from "@phosphor-icons/react/dist/ssr/House";
import { WarningCircleIcon } from "@phosphor-icons/react/dist/ssr/WarningCircle";
import Link from "next/link";
import { useEffect } from "react";
import { Button } from "@/shared/components/ui/button";
import {
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/shared/components/ui/empty";
import { AppIcon } from "@/shared/components/ui/icon";
import {
  captureOperationError,
  pageDomain,
} from "@/shared/observability/operation";

export type RouteErrorProps = {
  error: Error & { digest?: string };
  retry: () => void;
};

export function RouteErrorHeader({ error }: Pick<RouteErrorProps, "error">) {
  useEffect(
    () =>
      captureOperationError(
        `${pageDomain(window.location.pathname)}.render`,
        error,
      ),
    [error],
  );
  return (
    <EmptyHeader>
      <EmptyMedia variant="icon" className="bg-destructive/10 text-destructive">
        <AppIcon icon={WarningCircleIcon} />
      </EmptyMedia>
      <EmptyTitle>Something Went Wrong</EmptyTitle>
      <EmptyDescription>
        This page hit an unexpected error. Try again, or head back home.
      </EmptyDescription>
      {error.digest && (
        <p className="font-mono text-xs text-muted-foreground">
          Ref: {error.digest}
        </p>
      )}
    </EmptyHeader>
  );
}

export function RouteErrorActions({ retry }: Pick<RouteErrorProps, "retry">) {
  return (
    <EmptyContent className="flex-row justify-center">
      <Button onClick={retry}>
        <AppIcon icon={ArrowClockwiseIcon} />
        Try again
      </Button>
      <Button variant="outline" nativeButton={false} render={<Link href="/" />}>
        <AppIcon icon={HouseIcon} />
        Home
      </Button>
    </EmptyContent>
  );
}
