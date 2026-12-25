import { queryOptions, skipToken } from "@tanstack/react-query";
import { ApiError } from "@/shared/clients/http";
import { getChat, listChats } from "../api/chats.api";

export function isMissingChat(error: unknown) {
  return (
    error instanceof ApiError &&
    error.status === 404 &&
    error.code === "CHAT_NOT_FOUND"
  );
}

export const chatsOptions = queryOptions({
  queryKey: ["chats"],
  queryFn: ({ signal }) => listChats(signal),
});

export function chatOptions(chatId?: string) {
  return queryOptions({
    queryKey: ["chat", chatId],
    queryFn: chatId ? ({ signal }) => getChat(chatId, signal) : skipToken,
    staleTime: 30_000,
    retry: (count, error) => !isMissingChat(error) && count < 3,
  });
}
