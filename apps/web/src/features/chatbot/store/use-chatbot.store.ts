import { create } from "zustand";

import {
  DEFAULT_TEXT_GENERATION_MODEL_ID,
  type TextGenerationModelId,
} from "@/features/text-generation";

interface ChatbotState {
  modelId: TextGenerationModelId;
  input: string;
  isListOpen: boolean;
  setModelId: (modelId: TextGenerationModelId) => void;
  setInput: (input: string) => void;
  toggleList: () => void;
  setListOpen: (isListOpen: boolean) => void;
}

export const useChatbotStore = create<ChatbotState>()((set) => ({
  modelId: DEFAULT_TEXT_GENERATION_MODEL_ID,
  input: "",
  isListOpen: false,
  setModelId: (modelId) => set({ modelId }),
  setInput: (input) => set({ input }),
  toggleList: () => set((state) => ({ isListOpen: !state.isListOpen })),
  setListOpen: (isListOpen) => set({ isListOpen }),
}));
