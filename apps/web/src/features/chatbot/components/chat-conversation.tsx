"use client";

import { notFound } from "next/navigation";

import { ErrorState } from "@/shared/components/feedback/error-state";
import { ChatComposer } from "@/features/chatbot/components/chat-composer";
import { ChatEmptyState } from "@/features/chatbot/components/chat-empty-state";
import { ChatHeader } from "@/features/chatbot/components/chat-header";
import { ChatMessages } from "@/features/chatbot/components/chat-messages";
import { useChatbot } from "@/features/chatbot/hooks/use-chatbot";

export function ChatConversation({ chatId }: { chatId?: string }) {
  const chat = useChatbot(chatId);

  if (chat.missing) notFound();
  if (chat.loadError) {
    return <ErrorState error={chat.loadError} retry={chat.reload} />;
  }

  return (
    <>
      <ChatHeader key={chatId ?? "new"} chatId={chatId} title={chat.title} />

      <main className="min-h-0 flex-1 overflow-y-auto">
        {chat.messages.length === 0 && !chat.isLoading ? (
          <ChatEmptyState onSelect={chat.sendMessage} />
        ) : (
          <ChatMessages
            action={chat.action}
            endRef={chat.endRef}
            error={chat.error}
            isPending={chat.isPending}
            messages={chat.messages}
            onRetry={chat.retry}
          />
        )}
      </main>

      <ChatComposer isPending={chat.isPending} onSend={chat.sendMessage} />
    </>
  );
}
