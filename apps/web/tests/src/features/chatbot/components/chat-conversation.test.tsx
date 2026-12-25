import assert from "node:assert/strict";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToStaticMarkup } from "react-dom/server";
import { test, vi } from "vite-plus/test";

import { ChatConversation } from "@/features/chatbot/components/chat-conversation";
import { chatOptions } from "@/features/chatbot/hooks/chats.query";
import { ApiError } from "@/shared/clients/http";

vi.mock("next/navigation", () => ({
  useRouter: () => ({}),
  notFound: () => {
    throw new Error("Chat not-found boundary");
  },
}));

async function renderFailedChat(error: Error) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, retryOnMount: false } },
  });
  await client.prefetchQuery({
    queryKey: chatOptions("saved").queryKey,
    queryFn: () => Promise.reject(error),
  });
  return renderToStaticMarkup(
    <QueryClientProvider client={client}>
      <ChatConversation chatId="saved" />
    </QueryClientProvider>,
  );
}

test("a missing conversation selects the chat not-found boundary", async () => {
  await assert.rejects(
    renderFailedChat(new ApiError("Chat not found", 404, "CHAT_NOT_FOUND")),
    /Chat not-found boundary/,
  );
});

test("other chat failures offer retry instead of starting an empty chat", async () => {
  for (const error of [
    new ApiError("Endpoint unavailable", 404, "NOT_FOUND"),
    new ApiError("Unavailable", 503, "SERVICE_UNAVAILABLE"),
    new Error("Offline"),
  ]) {
    assert.match(await renderFailedChat(error), /Retry/);
  }
});
