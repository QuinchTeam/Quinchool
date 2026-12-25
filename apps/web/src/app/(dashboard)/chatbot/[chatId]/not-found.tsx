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

export const metadata: Metadata = { title: "Chat Not Found - Quinchool" };

export default function NotFound() {
  return (
    <main className="flex flex-1 items-center justify-center p-6">
      <Empty>
        <EmptyHeader>
          <EmptyTitle className="text-4xl">Chat not found</EmptyTitle>
          <EmptyDescription>
            This conversation is no longer available.
          </EmptyDescription>
        </EmptyHeader>
        <EmptyContent>
          <Button nativeButton={false} render={<Link href="/chatbot" />}>
            Start a new chat
          </Button>
        </EmptyContent>
      </Empty>
    </main>
  );
}
