import type { PendingToolAction } from "@/features/chatbot/types/chat";

export interface ToolActionProps {
  action: PendingToolAction;
  error: string;
  isPending: boolean;
  onDismiss: () => void;
  onSubmit: (values: Record<string, unknown>) => void;
}

export type ToolActionRenderer = (props: ToolActionProps) => React.ReactNode;
