import type { Metadata } from "next";

import { ChatConversation } from "@/features/chatbot/components/chat-conversation";

export const metadata: Metadata = { title: "Chatbot - Quinchool" };

export default async function Page({
  params,
}: {
  params: Promise<{ chatId: string }>;
}) {
  const { chatId } = await params;

  return (
    <div className="flex min-w-0 flex-1 flex-col">
      <ChatConversation chatId={chatId} />
    </div>
  );
}
