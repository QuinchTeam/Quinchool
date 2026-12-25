"use client";

import { useQuery } from "@tanstack/react-query";
import { chatOptions, chatsOptions } from "./chats.query";

export function useChats() {
  return useQuery(chatsOptions);
}

export function useChat(chatId?: string) {
  return useQuery(chatOptions(chatId));
}
