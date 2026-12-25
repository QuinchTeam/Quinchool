"use client";

import { chatbotRequestSchema } from "../schemas/chatbot";
import { toast } from "sonner";
import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { chatOptions, chatsOptions, isMissingChat } from "./chats.query";
import { useChatbotStore } from "@/features/chatbot/store/use-chatbot.store";
import { useChat } from "./use-chats.query";
import {
  useSendMessage,
  useConfirmToolAction,
  useDismissToolAction,
} from "./use-chats.mutation";
import type { ChatTurn, DisplayMessage } from "@/features/chatbot/types/chat";

// Keep only optimistic state here; persisted history comes from the server.
export function useChatConversation(chatId?: string) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const modelId = useChatbotStore((state) => state.modelId);
  const setInput = useChatbotStore((state) => state.setInput);
  const [optimistic, setOptimistic] = useState<DisplayMessage[]>([]);
  const endRef = useRef<HTMLDivElement>(null);
  const scrolledChatId = useRef<string | undefined | null>(null);

  const chat = useChat(chatId);

  // Show the optimistic bubble until server history includes the reply.
  const messages: DisplayMessage[] = [
    ...(chat.data?.messages ?? []),
    ...optimistic,
  ];

  async function settle(turn: ChatTurn) {
    if (!chatId) {
      // Keep the optimistic bubble and prefetch the new chat, so neither page flashes empty while navigating.
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: chatsOptions.queryKey }),
        queryClient.prefetchQuery(chatOptions(turn.chatId)),
      ]);
      router.push(`/chatbot/${turn.chatId}`);
      return;
    }

    await Promise.all([
      queryClient.invalidateQueries({
        queryKey: chatOptions(turn.chatId).queryKey,
      }),
      queryClient.invalidateQueries({ queryKey: chatsOptions.queryKey }),
    ]);
    setOptimistic([]);
  }

  const reply = useSendMessage(settle, () => setOptimistic([]));
  const action = useConfirmToolAction(settle);
  const dismiss = useDismissToolAction();

  const isPending = reply.isPending || action.isPending || dismiss.isPending;
  const lastMessageId = messages.at(-1)?.id;

  useEffect(() => {
    if (lastMessageId || reply.isPending) {
      // scrollIntoView also scrolls outer containers, shoving the whole layout up; scroll only the list.
      const list = endRef.current?.closest("main");
      // Jump instantly on the first scroll for each chat (visiting); animate only new messages.
      const isFirst = scrolledChatId.current !== chatId;
      scrolledChatId.current = chatId;
      list?.scrollTo({
        top: list.scrollHeight,
        behavior: isFirst ? "instant" : "smooth",
      });
    }
  }, [chatId, lastMessageId, reply.isPending]);

  function sendMessage(content: string) {
    if (!content.trim() || isPending) return;
    const input = chatbotRequestSchema.safeParse({ chatId, content, modelId });
    if (!input.success) {
      toast.error(input.error.issues[0].message);
      return;
    }

    setOptimistic([
      {
        content: input.data.content,
        id: crypto.randomUUID(),
        pending: true,
        role: "user",
      },
    ]);
    setInput("");
    reply.mutate(input.data);
  }

  return {
    action: {
      dismiss: (message: DisplayMessage) => {
        if (!chatId) return;
        action.reset();
        dismiss.mutate({ chatId, messageId: message.id });
      },
      error: (action.error ?? dismiss.error)?.message ?? "",
      isPending: action.isPending || dismiss.isPending,
      submit: (message: DisplayMessage, values: Record<string, unknown>) => {
        if (!message.pendingAction || !chatId) return;
        dismiss.reset();
        action.mutate({
          action: message.pendingAction,
          chatId,
          messageId: message.id,
          modelId,
          values,
        });
      },
    },
    endRef,
    error: reply.error?.message ?? "",
    isLoading: chat.isLoading,
    missing: isMissingChat(chat.error),
    loadError: chat.data ? null : chat.error,
    refetch: chat.refetch,
    isPending,
    messages,
    retrySend: () => reply.variables && sendMessage(reply.variables.content),
    sendMessage,
    title: chat.data?.title ?? null,
  };
}

export type ChatbotActions = ReturnType<typeof useChatConversation>["action"];
