"use client";

import { InfoIcon } from "@phosphor-icons/react/dist/ssr/Info";
import { XIcon } from "@phosphor-icons/react/dist/ssr/X";
import { AppIcon, type AppIconProps } from "@/shared/components/ui/icon";
import {
  Handle,
  Position,
  useInternalNode,
  useNodeConnections,
  useReactFlow,
} from "@xyflow/react";
import type { ReactNode } from "react";

import { Button } from "@/shared/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/shared/components/ui/popover";
function InfoRow({
  label,
  value,
  mono,
}: {
  label: string;
  value: string;
  mono?: boolean;
}) {
  return (
    <div className="flex items-baseline justify-between gap-4">
      <span className="text-muted-foreground">{label}</span>
      <span className={mono ? "truncate font-mono" : "truncate"}>{value}</span>
    </div>
  );
}

function ConnectionRow({ label, ids }: { label: string; ids: string[] }) {
  return (
    <div className="grid gap-1">
      <span className="text-muted-foreground">
        {label} ({ids.length})
      </span>
      <span className="break-words font-mono">
        {ids.length ? ids.join(", ") : "—"}
      </span>
    </div>
  );
}

function NodeInfoPopover({ id }: { id: string }) {
  const connections = useNodeConnections({ id });

  // Subscribe to the store; getNode() snapshots do not update while a node is dragged.
  const node = useInternalNode(id);
  const nodeType = node?.type ?? "—";
  const absolute = node?.internals.positionAbsolute;
  const position = absolute
    ? `${Math.round(absolute.x)}, ${Math.round(absolute.y)}`
    : "—";

  // Self-loops intentionally appear in both neighbor lists.
  const incoming = connections
    .filter((connection) => connection.target === id)
    .map((connection) => connection.source);
  const outgoing = connections
    .filter((connection) => connection.source === id)
    .map((connection) => connection.target);

  return (
    <Popover>
      <PopoverTrigger
        render={
          <Button
            className="nodrag"
            type="button"
            variant="ghost"
            size="icon-sm"
          />
        }
      >
        <AppIcon icon={InfoIcon} />
        <span className="sr-only">Node debug info</span>
      </PopoverTrigger>
      <PopoverContent align="end" className="nowheel grid w-64 gap-2 text-xs">
        <InfoRow label="ID" value={id} mono />
        <InfoRow label="Type" value={nodeType} />
        <InfoRow label="Position" value={position} />
        <ConnectionRow label="Incoming" ids={incoming} />
        <ConnectionRow label="Outgoing" ids={outgoing} />
      </PopoverContent>
    </Popover>
  );
}

export function NodeShell({
  active = false,
  id,
  icon,
  label,
  children,
}: {
  active?: boolean;
  id: string;
  icon: AppIconProps["icon"];
  label: string;
  children: ReactNode;
}) {
  const { deleteElements } = useReactFlow();

  return (
    <div
      className={`w-64 rounded-xl border bg-card text-card-foreground shadow-sm ${
        active ? "animate-pulse ring-2 ring-primary" : ""
      }`}
    >
      <Handle type="target" position={Position.Left} />
      <div className="flex items-center gap-2 border-b px-3 py-2">
        <AppIcon icon={icon} size={16} />
        <span className="text-sm font-medium">{label}</span>
        <div className="ml-auto flex items-center">
          <NodeInfoPopover id={id} />
          <Button
            className="nodrag"
            type="button"
            variant="ghost"
            size="icon-sm"
            onClick={() => deleteElements({ nodes: [{ id }] })}
          >
            <AppIcon icon={XIcon} />
            <span className="sr-only">Remove {label} node</span>
          </Button>
        </div>
      </div>
      <div className="p-3">{children}</div>
      <Handle type="source" position={Position.Right} />
    </div>
  );
}
