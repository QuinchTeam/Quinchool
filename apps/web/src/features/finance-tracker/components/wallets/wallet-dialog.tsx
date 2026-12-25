"use client";

import { PencilSimpleIcon } from "@phosphor-icons/react/dist/ssr/PencilSimple";
import { PlusCircleIcon } from "@phosphor-icons/react/dist/ssr/PlusCircle";
import { AppIcon } from "@/shared/components/ui/icon";
import { useState } from "react";
import { Button } from "@/shared/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/shared/components/ui/dialog";
import type { Wallet } from "@/features/finance-tracker/types/finance";
import { WalletForm } from "./wallet-form";

export function WalletDialog({ wallet }: { wallet?: Wallet }) {
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const title = wallet ? `Edit ${wallet.name}` : "Add wallet";

  return (
    <Dialog
      open={open}
      onOpenChange={(value) => {
        if (!pending) setOpen(value);
      }}
    >
      <DialogTrigger
        render={
          <Button
            variant={wallet ? "ghost" : "outline"}
            size={wallet ? "icon-sm" : "default"}
            title={title}
            aria-label={title}
          />
        }
      >
        <AppIcon icon={wallet ? PencilSimpleIcon : PlusCircleIcon} />
        {!wallet && "Add wallet"}
      </DialogTrigger>
      <DialogContent
        className="max-h-finance-dialog overflow-y-auto"
        showCloseButton={!pending}
      >
        <DialogHeader>
          <DialogTitle>{wallet ? "Edit Wallet" : "Add Wallet"}</DialogTitle>
        </DialogHeader>
        {open && (
          <WalletForm
            wallet={wallet}
            onSaved={() => setOpen(false)}
            onPendingChange={setPending}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}
