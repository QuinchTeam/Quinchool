"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";

import { TextModelSelector } from "@/features/text-generation/components/text-model-selector";
import { Button } from "@/shared/components/ui/button";
import { useTextGeneration } from "@/features/text-generation/hooks/use-text-generation";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/shared/components/ui/form";
import { Textarea } from "@/shared/components/ui/textarea";
import {
  DEFAULT_TEXT_GENERATION_MODEL_ID,
  getBackupModelName,
} from "@/features/text-generation/models/catalog";
import {
  type TextGenerationValues,
  textGenerationSchema,
} from "@/features/text-generation/schemas/text-generation";

export function TextGenerationForm() {
  const generateText = useTextGeneration();
  const backup = getBackupModelName(
    generateText.variables?.modelId,
    generateText.data?.modelId,
  );
  const form = useForm<TextGenerationValues>({
    resolver: zodResolver(textGenerationSchema),
    defaultValues: {
      modelId: DEFAULT_TEXT_GENERATION_MODEL_ID,
      prompt: "",
    },
  });

  return (
    <>
      <Form {...form}>
        <form
          onSubmit={form.handleSubmit((values) => generateText.mutate(values))}
          className="grid gap-4"
        >
          <FormField
            control={form.control}
            name="modelId"
            render={({ field }) => {
              return (
                <FormItem>
                  <TextModelSelector
                    label="Model"
                    value={field.value}
                    onValueChange={(modelId) => field.onChange(modelId)}
                  />
                  <FormMessage />
                </FormItem>
              );
            }}
          />
          <FormField
            control={form.control}
            name="prompt"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Prompt</FormLabel>
                <FormControl>
                  <Textarea
                    placeholder="Write what you want to generate."
                    {...field}
                  />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
          <Button
            type="submit"
            loading={generateText.isPending}
            loadingText="Generating..."
          >
            Submit
          </Button>
        </form>
      </Form>
      {(generateText.data || generateText.isError) && (
        <section className="grid gap-2 rounded-md border bg-muted/30 p-4">
          <h2 className="text-sm font-medium">
            {backup ? `Result from ${backup}` : "Result"}
          </h2>
          <p className="whitespace-pre-wrap text-sm text-muted-foreground">
            {generateText.data?.text ??
              generateText.error?.message ??
              "Failed to generate text"}
          </p>
        </section>
      )}
    </>
  );
}
