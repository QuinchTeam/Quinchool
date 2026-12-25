import assert from "node:assert/strict";
import { QueryClient, skipToken } from "@tanstack/react-query";
import { test, vi } from "vite-plus/test";

import { getChat } from "@/features/chatbot/api/chats.api";
import { chatOptions } from "@/features/chatbot/hooks/chats.query";

vi.mock("@/features/chatbot/api/chats.api", () => ({
  getChat: vi.fn(),
  listChats: vi.fn(),
}));

test("a new chat skips history until it has an ID", () => {
  assert.equal(chatOptions().queryFn, skipToken);
});

test("navigation reuses the prefetched conversation until invalidated", async () => {
  const client = new QueryClient();
  const chat = { id: "saved", title: "Example", messages: [] };
  vi.mocked(getChat).mockResolvedValue(chat);

  await client.prefetchQuery(chatOptions(chat.id));
  assert.deepEqual(await client.fetchQuery(chatOptions(chat.id)), chat);
  assert.equal(vi.mocked(getChat).mock.calls.length, 1);

  await client.invalidateQueries({ queryKey: chatOptions(chat.id).queryKey });
  await client.fetchQuery(chatOptions(chat.id));
  assert.equal(vi.mocked(getChat).mock.calls.length, 2);
  client.clear();
});
