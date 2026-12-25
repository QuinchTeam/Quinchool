import {
  addEdge,
  type Edge,
  type Node,
  type OnConnect,
  type OnEdgesChange,
  type OnNodesChange,
} from "@xyflow/react";
import { create } from "zustand";

import type { NodeCardType } from "../components/nodes";
import type { EnhancerNodeData } from "../components/nodes/enhancer-node";
import type { PromptNodeData } from "../components/nodes/prompt-node";
import type { TextGeneratorNodeData } from "../components/nodes/text-generator-node";
import { DEFAULT_TEXT_GENERATION_MODEL_ID } from "@/features/text-generation";

export const REMOVABLE_EDGE_TYPE = "removable";

type NodeData = PromptNodeData | EnhancerNodeData | TextGeneratorNodeData;

function createNodeData(type: NodeCardType): NodeData {
  switch (type) {
    case "prompt":
      return { text: "" };
    case "enhancer":
      return {
        enhancedPrompt: "",
        modelId: DEFAULT_TEXT_GENERATION_MODEL_ID,
        prompt: "",
      };
    case "textGenerator":
      return {
        generatedText: "",
        modelId: DEFAULT_TEXT_GENERATION_MODEL_ID,
        prompt: "",
      };
  }
}

let nodeCounter = 0;

interface FlowState {
  nodes: Node[];
  edges: Edge[];
  isRunning: boolean;
  onNodesChange: OnNodesChange;
  onEdgesChange: OnEdgesChange;
  onConnect: OnConnect;
  spawnNode: (type: NodeCardType, position: { x: number; y: number }) => void;
  updateNode: (id: string, data: Record<string, unknown>) => void;
  setActiveEdge: (id?: string) => void;
  clear: () => void;
}

export const useFlowStore = create<FlowState>()((set) => ({
  nodes: [],
  edges: [],
  isRunning: false,
  onNodesChange: (changes) =>
    set((state) => ({ nodes: changes.applyTo(state.nodes) })),
  onEdgesChange: (changes) =>
    set((state) => ({ edges: changes.applyTo(state.edges) })),
  onConnect: (connection) =>
    set((state) => ({
      edges: addEdge({ ...connection, type: REMOVABLE_EDGE_TYPE }, state.edges),
    })),
  spawnNode: (type, position) => {
    nodeCounter += 1;
    set((state) => ({
      nodes: [
        ...state.nodes,
        {
          id: `node-${nodeCounter}`,
          type,
          position,
          data: createNodeData(type),
        },
      ],
    }));
  },
  updateNode: (id, data) =>
    set((state) => ({
      nodes: state.nodes.map((node) =>
        node.id === id ? { ...node, data: { ...node.data, ...data } } : node,
      ),
    })),
  setActiveEdge: (id) =>
    set((state) => ({
      edges: state.edges.map((edge) => ({ ...edge, animated: edge.id === id })),
    })),
  clear: () => set({ nodes: [], edges: [] }),
}));
