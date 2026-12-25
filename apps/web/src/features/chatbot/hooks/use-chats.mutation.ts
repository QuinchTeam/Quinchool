"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { chatOptions, chatsOptions } from "./chats.query";
import {
  deleteChat,
  renameChat,
  sendChatMessage,
  runToolAction,
  dismissToolAction,
} from "../api/chats.api";
import type { ChatTurn } from "../types/chat";

export function useRenameChat() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: renameChat,
    onSuccess: (_chat, { chatId }) =>
      Promise.all([
        client.invalidateQueries({ queryKey: chatsOptions.queryKey }),
        client.invalidateQueries({ queryKey: chatOptions(chatId).queryKey }),
      ]),
  });
}

export function useDeleteChat() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: deleteChat,
    onSuccess: (_result, chatId) => {
      client.removeQueries({ queryKey: chatOptions(chatId).queryKey });
      return client.invalidateQueries({ queryKey: chatsOptions.queryKey });
    },
  });
}

export function useSendMessage(
  onSuccess: (turn: ChatTurn) => Promise<void>,
  onError: () => void,
) {
  return useMutation({ mutationFn: sendChatMessage, onSuccess, onError });
}

export function useConfirmToolAction(
  onSuccess: (turn: ChatTurn) => Promise<void>,
) {
  return useMutation({ mutationFn: runToolAction, onSuccess });
}

export function useDismissToolAction() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: dismissToolAction,
    onSuccess: (_, { chatId }) =>
      client.invalidateQueries({ queryKey: chatOptions(chatId).queryKey }),
  });
}
