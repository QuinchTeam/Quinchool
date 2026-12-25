import { CaretDownIcon } from "@phosphor-icons/react/dist/ssr/CaretDown";
import type { ReactNode } from "react";

export function Disclosure({
  label,
  open,
  children,
}: {
  label: string;
  open?: boolean;
  children: ReactNode;
}) {
  return (
    <details open={open} className="group/disclosure">
      <summary className="flex cursor-pointer list-none items-center gap-1 px-4 py-2 text-xs font-medium text-muted-foreground hover:text-foreground [&::-webkit-details-marker]:hidden">
        {label}
        <CaretDownIcon
          weight="regular"
          className="size-3 transition-transform group-not-open/disclosure:-rotate-90"
        />
      </summary>
      {children}
    </details>
  );
}
