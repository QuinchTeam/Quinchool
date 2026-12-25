import { create } from "zustand";

interface ResumeHeaderState {
  // Header slot lets the PDF preview portal its actions into the shared layout header.
  headerSlot: HTMLElement | null;
  setHeaderSlot: (element: HTMLElement | null) => void;
}

export const useResumeHeaderStore = create<ResumeHeaderState>()((set) => ({
  headerSlot: null,
  setHeaderSlot: (headerSlot) => set({ headerSlot }),
}));
