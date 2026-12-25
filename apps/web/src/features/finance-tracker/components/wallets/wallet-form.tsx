"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useId } from "react";
import { Controller, useForm } from "react-hook-form";
import { toast } from "sonner";
import { Button } from "@/shared/components/ui/button";
import { ColorInput, Input } from "@/shared/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/shared/components/ui/select";
import { useSaveWallet } from "@/features/finance-tracker/hooks/use-wallets.mutation";
import {
  WALLET_COLORS,
  WALLET_TYPES,
} from "@/features/finance-tracker/constants/wallets";
import { walletSchema } from "@/features/finance-tracker/schemas/transactions";
import {
  type Wallet,
  type WalletInput,
} from "@/features/finance-tracker/types/finance";
import { FinanceField } from "../shared/finance-field";

export function WalletForm({
  wallet,
  onSaved,
  onPendingChange,
}: {
  wallet?: Wallet;
  onSaved: () => void;
  onPendingChange: (pending: boolean) => void;
}) {
  const prefix = useId();
  const save = useSaveWallet();
  const {
    register,
    control,
    handleSubmit,
    formState: { errors },
  } = useForm<WalletInput>({
    resolver: zodResolver(walletSchema),
    defaultValues: wallet
      ? {
          name: wallet.name,
          type: wallet.type,
          color: wallet.color,
          openingBalance: wallet.openingBalance,
        }
      : {
          name: "",
          type: "CASH",
          color: WALLET_COLORS[0],
          openingBalance: "0.00",
        },
  });

  async function submit(values: WalletInput) {
    onPendingChange(true);
    try {
      await save.mutateAsync({ id: wallet?.id, values });
      toast.success(wallet ? "Wallet updated." : "Wallet added.");
      onSaved();
    } catch {
      // Preserve entered values and show the mutation error inside the form.
    } finally {
      onPendingChange(false);
    }
  }

  return (
    <form className="grid gap-5" onSubmit={handleSubmit(submit)} noValidate>
      <fieldset className="grid min-w-0 gap-5" disabled={save.isPending}>
        <FinanceField
          id={`${prefix}-name`}
          label="Name"
          error={errors.name?.message}
        >
          <Input
            id={`${prefix}-name`}
            maxLength={80}
            autoComplete="off"
            aria-invalid={!!errors.name}
            aria-describedby={errors.name ? `${prefix}-name-error` : undefined}
            {...register("name")}
          />
        </FinanceField>
        <FinanceField
          id={`${prefix}-type`}
          label="Wallet type"
          error={errors.type?.message}
        >
          <Controller
            control={control}
            name="type"
            render={({ field }) => (
              <Select
                value={field.value}
                onValueChange={(value) => {
                  if (value) field.onChange(value);
                }}
                items={WALLET_TYPES}
              >
                <SelectTrigger
                  id={`${prefix}-type`}
                  className="w-full"
                  onBlur={field.onBlur}
                  ref={field.ref}
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {Object.entries(WALLET_TYPES).map(([value, label]) => (
                    <SelectItem key={value} value={value}>
                      {label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          />
        </FinanceField>
        <FinanceField
          id={`${prefix}-balance`}
          label="Opening balance (₱)"
          error={errors.openingBalance?.message}
        >
          <Input
            id={`${prefix}-balance`}
            inputMode="decimal"
            aria-invalid={!!errors.openingBalance}
            aria-describedby={
              errors.openingBalance ? `${prefix}-balance-error` : undefined
            }
            {...register("openingBalance")}
          />
        </FinanceField>
        <FinanceField
          id={`${prefix}-color`}
          label="Color"
          error={errors.color?.message}
        >
          <Controller
            control={control}
            name="color"
            render={({ field }) => (
              <div className="flex flex-wrap items-center gap-2">
                {WALLET_COLORS.map((color) => (
                  <Button
                    control="swatch"
                    key={color}
                    type="button"
                    style={{ backgroundColor: color }}
                    aria-label={`Color ${color}`}
                    title={color}
                    aria-pressed={field.value === color}
                    onClick={() => field.onChange(color)}
                  />
                ))}
                <ColorInput
                  id={`${prefix}-color`}
                  {...field}
                  title="Custom color"
                  aria-label="Custom color"
                />
              </div>
            )}
          />
        </FinanceField>
      </fieldset>
      {save.error && (
        <p role="alert" className="text-sm text-destructive">
          {save.error.message}
        </p>
      )}
      <Button type="submit" loading={save.isPending} loadingText="Saving...">
        Save wallet
      </Button>
    </form>
  );
}
