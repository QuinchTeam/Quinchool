"use client";

import type { ReactNode } from "react";
import { createPortal } from "react-dom";

import { useResumeHeaderStore } from "@/features/resume-builder/store/use-resume-header.store";

// Tabs portal actions here because the shared header sits outside their PDF state.
export function ResumeHeaderActionsSlot() {
  const setHeaderSlot = useResumeHeaderStore((state) => state.setHeaderSlot);
  return <div ref={setHeaderSlot} className="contents" />;
}

export function ResumeHeaderActions({ children }: { children: ReactNode }) {
  const element = useResumeHeaderStore((state) => state.headerSlot);
  return element ? createPortal(children, element) : null;
}
