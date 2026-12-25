import type { Metadata } from "next";
import Link from "next/link";

import { Button } from "@/shared/components/ui/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from "@/shared/components/ui/empty";

export const metadata: Metadata = { title: "Not Found - Quinchool" };

export default function NotFound() {
  return (
    <main className="flex flex-1 items-center justify-center p-6">
      <Empty>
        <EmptyHeader>
          <EmptyTitle className="text-4xl">404</EmptyTitle>
          <EmptyDescription>
            This page doesn&apos;t exist or was moved.
          </EmptyDescription>
        </EmptyHeader>
        <EmptyContent>
          <Button nativeButton={false} render={<Link href="/" />}>
            Back to home
          </Button>
        </EmptyContent>
      </Empty>
    </main>
  );
}
