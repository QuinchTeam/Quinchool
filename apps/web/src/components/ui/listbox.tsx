import type { ReactNode } from "react";

const styles = {
  column: "no-scrollbar relative flex max-h-64 flex-col gap-1 overflow-y-auto",
  popup:
    "nodrag nowheel absolute top-full right-0 left-0 z-50 mt-1 max-h-60 overflow-auto rounded-md border bg-popover p-1 text-popover-foreground shadow-md",
};

export function Listbox({
  variant,
  children,
  "aria-label": label,
}: {
  variant: keyof typeof styles;
  children: ReactNode;
  "aria-label": string;
}) {
  return (
    <div role="listbox" aria-label={label} className={styles[variant]}>
      {children}
    </div>
  );
}
