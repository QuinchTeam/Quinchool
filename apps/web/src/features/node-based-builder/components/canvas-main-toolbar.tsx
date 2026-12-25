import { PlayIcon } from "@phosphor-icons/react/dist/ssr/Play";
import { TrashIcon } from "@phosphor-icons/react/dist/ssr/Trash";
import { AppIcon } from "@/shared/components/ui/icon";

import { Button } from "@/shared/components/ui/button";
import { useFlowExecution } from "@/features/node-based-builder/hooks/use-flow-execution.workflow";
import { useFlowStore } from "@/features/node-based-builder/store/use-flow.store";

export function CanvasMainToolbar() {
  const onClear = useFlowStore((state) => state.clear);
  const { runFlow, isPending } = useFlowExecution();

  return (
    <div className="flex items-center gap-2 rounded-xl border bg-card p-2 shadow-sm">
      <Button
        loading={isPending}
        loadingText="Running..."
        onClick={runFlow}
        size="sm"
        type="button"
      >
        <AppIcon icon={PlayIcon} />
        Run Flow
      </Button>
      <Button
        disabled={isPending}
        onClick={onClear}
        size="icon-sm"
        type="button"
        variant="outline"
      >
        <AppIcon icon={TrashIcon} />
        <span className="sr-only">Clear canvas</span>
      </Button>
    </div>
  );
}
