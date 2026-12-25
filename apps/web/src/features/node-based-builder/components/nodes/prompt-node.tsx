"use client";

import { Textarea } from "@/shared/components/ui/textarea";
import { ParagraphIcon } from "@phosphor-icons/react/dist/ssr/Paragraph";
import { type Node, type NodeProps, useReactFlow } from "@xyflow/react";

import { NodeShell } from "./node-shell";

export type PromptNodeData = {
  executionError?: string;
  executionState?: "running";
  text: string;
};
export type PromptFlowNode = Node<PromptNodeData, "prompt">;

export function PromptNode({ id, data }: NodeProps<PromptFlowNode>) {
  const { updateNodeData } = useReactFlow();

  return (
    <NodeShell
      active={data.executionState === "running"}
      id={id}
      icon={ParagraphIcon}
      label="Prompt"
    >
      <Textarea
        variant="canvas"
        onChange={(event) => updateNodeData(id, { text: event.target.value })}
        placeholder="Text..."
        value={data.text}
      />
    </NodeShell>
  );
}
