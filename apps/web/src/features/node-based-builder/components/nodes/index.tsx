"use client";
import type { NodeTypes } from "@xyflow/react";
import { BrainIcon } from "@phosphor-icons/react/dist/ssr/Brain";
import { MagicWandIcon } from "@phosphor-icons/react/dist/ssr/MagicWand";
import { ParagraphIcon } from "@phosphor-icons/react/dist/ssr/Paragraph";

import { EnhancerNode } from "./enhancer-node";
import { PromptNode } from "./prompt-node";
import { TextGeneratorNode } from "./text-generator-node";

export const NODE_DRAG_MIME = "application/reactflow-type";

// Add node types here so toolbar options and canvas registration stay aligned.
export const NODE_CARDS = [
  { type: "prompt", label: "Prompt", icon: ParagraphIcon },
  { type: "enhancer", label: "Enhancer", icon: MagicWandIcon },
  { type: "textGenerator", label: "Text Generator", icon: BrainIcon },
] as const;

export type NodeCardType = (typeof NODE_CARDS)[number]["type"];

export const nodeTypes: NodeTypes = {
  prompt: PromptNode,
  enhancer: EnhancerNode,
  textGenerator: TextGeneratorNode,
};
