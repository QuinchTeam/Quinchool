"use client";

import { notFound } from "next/navigation";

import { ErrorState } from "@/shared/components/feedback/error-state";
import { ChatComposer } from "@/features/chatbot/components/chat-composer";
import { ChatEmptyState } from "@/features/chatbot/components/chat-empty-state";
import { ChatHeader } from "@/features/chatbot/components/chat-header";
import { ChatMessages } from "@/features/chatbot/components/chat-messages";
import { useChatConversation } from "@/features/chatbot/hooks/use-chat-conversation.workflow";

export function ChatConversation({ chatId }: { chatId?: string }) {
  const chat = useChatConversation(chatId);

  if (chat.missing) notFound();
  if (chat.loadError) {
    return (
      <ErrorState error={chat.loadError} retry={() => void chat.refetch()} />
    );
  }

  return (
    <>
      <ChatHeader key={chatId ?? "new"} chatId={chatId} title={chat.title} />

      <main className="min-h-0 flex-1 overflow-y-auto">
        {chat.messages.length === 0 && !chat.isLoading && !chat.error ? (
          <ChatEmptyState onSelect={chat.sendMessage} />
        ) : (
          <ChatMessages
            action={chat.action}
            endRef={chat.endRef}
            error={chat.error}
            isPending={chat.isPending}
            messages={chat.messages}
            onRetry={chat.retrySend}
          />
        )}
      </main>

      <ChatComposer isPending={chat.isPending} onSend={chat.sendMessage} />
    </>
  );
}
