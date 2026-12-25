"use client";

import { CaretDownIcon } from "@phosphor-icons/react/dist/ssr/CaretDown";
import { CheckIcon } from "@phosphor-icons/react/dist/ssr/Check";
import { AppIcon } from "@/shared/components/ui/icon";
import { useEffect, useRef, useState } from "react";

import { ModelIcon } from "@/features/text-generation/components/model-icon";
import { Button } from "@/shared/components/ui/button";
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxItem,
  ComboboxList,
  ComboboxTrigger,
} from "@/shared/components/ui/combobox";
import { Listbox } from "@/shared/components/ui/listbox";
import { Label } from "@/shared/components/ui/label";
import {
  TEXT_GENERATION_MODELS,
  type TextGenerationModelConfig,
} from "@/features/text-generation/models/catalog";
import type { TextGenerationModelId } from "@/features/text-generation/models/ids";

const models: readonly TextGenerationModelConfig[] = TEXT_GENERATION_MODELS;

export function TextModelSelector({
  label,
  hideLabel = false,
  inCanvas = false,
  onValueChange,
  value,
}: {
  label: string;
  hideLabel?: boolean;
  inCanvas?: boolean;
  onValueChange: (modelId: TextGenerationModelId) => void;
  value: TextGenerationModelId;
}) {
  const anchor = useRef<HTMLDivElement>(null);
  const selectedModel = models.find((model) => model.id === value);

  if (inCanvas) {
    return (
      <CanvasTextModelSelector
        label={label}
        onValueChange={onValueChange}
        value={value}
      />
    );
  }

  return (
    <div className="grid min-w-0 grid-cols-1 gap-2">
      <Label className={hideLabel ? "sr-only" : undefined}>{label}</Label>
      <Combobox
        filter={null}
        items={models}
        itemToStringValue={(model) => model.name}
        value={selectedModel}
        onValueChange={(model) => {
          if (model) {
            onValueChange(model.id);
          }
        }}
      >
        <div ref={anchor} className="w-full">
          <ComboboxTrigger
            render={
              <Button
                className="h-auto w-full justify-between border-input bg-card py-2 active:scale-100 dark:bg-input/30"
                type="button"
                variant="outline"
              />
            }
          >
            {selectedModel ? (
              <span className="flex min-w-0 items-center gap-3">
                <ModelIcon className="size-5" modelId={selectedModel.id} />
                <span className="truncate font-bold">{selectedModel.name}</span>
              </span>
            ) : (
              "Select a model"
            )}
          </ComboboxTrigger>
        </div>
        <ComboboxContent anchor={anchor} className="w-128">
          <ComboboxEmpty>No model found.</ComboboxEmpty>
          <ComboboxList>
            {(model) => {
              const providerCount = Object.keys(model.providerModels).length;

              return (
                <ComboboxItem key={model.id} value={model}>
                  <div className="shrink-0 self-start rounded-lg bg-background p-2">
                    <ModelIcon modelId={model.id} />
                  </div>
                  <span className="grid min-w-0 gap-1">
                    {/* The provider count drops under the name instead of squeezing it on narrow screens. */}
                    <span className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                      <span className="font-bold">{model.name}</span>
                      <span className="font-mono text-xs whitespace-nowrap text-muted-foreground">
                        ({providerCount} Provider
                        {providerCount === 1 ? "" : "s"})
                      </span>
                    </span>
                    <span className="text-sm text-muted-foreground max-md:line-clamp-2">
                      {model.description}
                    </span>
                  </span>
                </ComboboxItem>
              );
            }}
          </ComboboxList>
        </ComboboxContent>
      </Combobox>
    </div>
  );
}

function CanvasTextModelSelector({
  label,
  onValueChange,
  value,
}: {
  label: string;
  onValueChange: (modelId: TextGenerationModelId) => void;
  value: TextGenerationModelId;
}) {
  const [open, setOpen] = useState(false);
  const wrapperRef = useRef<HTMLDivElement>(null);
  const selectedModel = models.find((model) => model.id === value);

  useEffect(() => {
    if (!open) {
      return;
    }

    const closeOnOutsidePress = (event: PointerEvent) => {
      if (!wrapperRef.current?.contains(event.target as globalThis.Node)) {
        setOpen(false);
      }
    };

    document.addEventListener("pointerdown", closeOnOutsidePress);
    return () =>
      document.removeEventListener("pointerdown", closeOnOutsidePress);
  }, [open]);

  return (
    <div className="grid gap-2">
      <Label>{label}</Label>
      <div ref={wrapperRef} className="relative">
        <Button
          control="listTrigger"
          aria-expanded={open}
          aria-haspopup="listbox"
          onClick={() => setOpen((current) => !current)}
          onPointerDown={(event) => event.stopPropagation()}
          type="button"
        >
          <span className="flex min-w-0 items-center gap-2">
            {selectedModel ? (
              <ModelIcon className="size-4" modelId={selectedModel.id} />
            ) : null}
            <span className="truncate">
              {selectedModel?.name ?? "Select a model"}
            </span>
          </span>
          <AppIcon
            className="size-4 shrink-0 opacity-50"
            icon={CaretDownIcon}
          />
        </Button>
        {open ? (
          <Listbox variant="popup" aria-label={label}>
            {models.map((model) => {
              const selected = model.id === value;

              return (
                <Button
                  control="listOption"
                  aria-selected={selected}
                  key={model.id}
                  onClick={() => {
                    onValueChange(model.id);
                    setOpen(false);
                  }}
                  onPointerDown={(event) => event.stopPropagation()}
                  role="option"
                  type="button"
                >
                  <ModelIcon className="size-4 shrink-0" modelId={model.id} />
                  <span className="min-w-0 flex-1 truncate">{model.name}</span>
                  {selected ? <CheckIcon className="size-4 shrink-0" /> : null}
                </Button>
              );
            })}
          </Listbox>
        ) : null}
      </div>
    </div>
  );
}
