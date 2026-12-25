import type { ChatbotRequest } from "../schemas/chatbot";
import type {
  ChatSummary,
  ChatTurn,
  PendingToolAction,
  StoredChat,
} from "@/features/chatbot/types/chat";
import type { TextGenerationModelId } from "@/features/text-generation";
import { apiUrl, readApiData, withCredentials } from "@/shared/clients/http";
import { apiFetch, observeOperation } from "@/shared/observability/operation";

const FALLBACK_ERROR = "The assistant could not respond.";

export function listChats(signal: AbortSignal): Promise<ChatSummary[]> {
  return request<ChatSummary[]>("/chatbot/chats", { signal });
}

export function getChat(
  chatId: string,
  signal: AbortSignal,
): Promise<StoredChat> {
  return request<StoredChat>(`/chatbot/chats/${chatId}`, { signal });
}

export function renameChat({
  chatId,
  title,
}: {
  chatId: string;
  title: string;
}): Promise<ChatSummary> {
  return request<ChatSummary>(`/chatbot/chats/${chatId}`, {
    method: "PATCH",
    body: { title },
  });
}

export function deleteChat(chatId: string): Promise<void> {
  return request<void>(`/chatbot/chats/${chatId}`, { method: "DELETE" });
}

export async function sendChatMessage(body: ChatbotRequest): Promise<ChatTurn> {
  return observeOperation("chatbot.send-message", async () => {
    const turn = await request<ChatTurn>("/chatbot/messages", {
      method: "POST",
      body,
    });

    // A pending tool form is a valid reply even when its text is empty.
    if (!turn.text && !turn.pendingAction) {
      throw new Error(FALLBACK_ERROR);
    }

    return turn;
  });
}

// Return the model's follow-up after the user confirms a write.
export function runToolAction({
  action,
  chatId,
  messageId,
  modelId,
  values,
}: {
  action: PendingToolAction;
  chatId: string;
  messageId: string;
  modelId: TextGenerationModelId;
  values: Record<string, unknown>;
}): Promise<ChatTurn> {
  return request<ChatTurn>("/chatbot/action-confirmations", {
    method: "POST",
    body: {
      chatId,
      messageId,
      tool: action.tool,
      arguments: action.arguments,
      values,
      modelId,
    },
  });
}

export function dismissToolAction(body: {
  chatId: string;
  messageId: string;
}): Promise<void> {
  return request<void>("/chatbot/action-dismissals", {
    method: "POST",
    body,
  });
}

async function request<T>(
  path: string,
  init: { method?: string; body?: unknown; signal?: AbortSignal } = {},
): Promise<T> {
  return observeOperation("chatbot.request", async () => {
    const response = await apiFetch(apiUrl(path), {
      ...withCredentials,
      signal: init.signal,
      method: init.method ?? "GET",
      headers: init.body ? { "Content-Type": "application/json" } : undefined,
      body: init.body ? JSON.stringify(init.body) : undefined,
      cache: "no-store",
    });

    return readApiData<T>(response, FALLBACK_ERROR);
  });
}
