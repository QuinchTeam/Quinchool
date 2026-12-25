import type { Metadata } from "next";

import { ChatConversation } from "@/features/chatbot/components/chat-conversation";

// Visiting New chat creates no row until the first message is sent.
export const metadata: Metadata = { title: "Chatbot - Quinchool" };

export default function Page() {
  return (
    <div className="flex min-w-0 flex-1 flex-col">
      <ChatConversation />
    </div>
  );
}
