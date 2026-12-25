import { Button as ButtonPrimitive } from "@base-ui/react/button";
import { cva, type VariantProps } from "class-variance-authority";

import { Spinner } from "@/shared/components/ui/spinner";
import { cn } from "@/shared/utils/cn";

const buttonVariants = cva(
  "cursor-pointer active:scale-95 group/button inline-flex shrink-0 items-center justify-center gap-2 border border-transparent bg-clip-padding text-sm antialiased font-medium whitespace-nowrap transition-all outline-none select-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/20 disabled:pointer-events-none disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-5",
  {
    variants: {
      variant: {
        default:
          "bg-primary bg-clip-border border border-primary text-primary-foreground hover:bg-primary/80 focus-visible:border-background",
        outline:
          "border-input hover:bg-muted hover:text-foreground aria-expanded:bg-muted aria-expanded:text-foreground dark:hover:bg-secondary dark:aria-expanded:bg-secondary",
        secondary:
          "bg-secondary text-secondary-foreground hover:bg-secondary/80 aria-expanded:bg-secondary/80",
        ghost:
          "hover:bg-muted hover:text-foreground aria-expanded:bg-muted aria-expanded:text-foreground dark:hover:bg-muted/50",
        destructive:
          "bg-destructive/10 text-destructive hover:bg-destructive/20 focus-visible:border-destructive focus-visible:ring-destructive/20 dark:bg-destructive/20 dark:hover:bg-destructive/30",
        link: "link-underline duration-300",
      },
      size: {
        default:
          "h-14 px-6 has-data-[icon=inline-end]:pr-5 has-data-[icon=inline-start]:pl-5",
        xs: "h-10 px-4 text-xs has-data-[icon=inline-end]:pr-3 has-data-[icon=inline-start]:pl-3 [&_svg:not([class*='size-'])]:size-4",
        sm: "h-12 px-5 has-data-[icon=inline-end]:pr-4 has-data-[icon=inline-start]:pl-4",
        lg: "h-16 px-7 has-data-[icon=inline-end]:pr-6 has-data-[icon=inline-start]:pl-6",
        icon: "size-14",
        "icon-xs": "size-10 [&_svg:not([class*='size-'])]:size-4",
        "icon-sm": "size-12",
        "icon-lg": "size-16",
      },
      rounded: {
        full: "rounded-lg",
        sm: "rounded-sm",
      },
    },
    // Size padding would push or clip the link underline off the text.
    compoundVariants: [{ variant: "link", class: "h-auto rounded-none px-0" }],
    defaultVariants: {
      variant: "default",
      size: "default",
      rounded: "full",
    },
  },
);

const controlStyles = {
  avatar:
    "group relative shrink-0 rounded-full outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
  dismiss:
    "rounded-sm text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/20",
  editableTitle:
    "flex max-w-full cursor-text items-center rounded px-2 py-1 hover:bg-muted focus-visible:outline-ring",
  info: "rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring",
  listOption:
    "flex w-full items-center gap-2 rounded-sm px-2 py-1.5 text-left text-sm outline-none hover:bg-accent hover:text-accent-foreground focus-visible:bg-accent focus-visible:text-accent-foreground",
  listTrigger:
    "nodrag flex h-9 w-full items-center justify-between rounded-md border border-input bg-card px-3 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/20 dark:bg-input/30",
  swatch:
    "size-12 rounded-sm border-2 border-transparent outline-offset-2 aria-pressed:border-foreground focus-visible:outline-2 focus-visible:outline-ring",
} as const;

function Button({
  className,
  variant = "default",
  size = "default",
  rounded = "full",
  control,
  loading = false,
  loadingText,
  disabled,
  children,
  ...props
}: ButtonPrimitive.Props &
  VariantProps<typeof buttonVariants> & {
    // Custom controls such as color swatches supply their own sizing and appearance.
    control?: keyof typeof controlStyles;
    loading?: boolean;
    // Gerund shown next to the spinner, e.g. "Saving...". Omit on icon-only buttons.
    loadingText?: string;
  }) {
  return (
    <ButtonPrimitive
      data-slot="button"
      className={
        control
          ? cn(controlStyles[control], className)
          : cn(buttonVariants({ variant, size, rounded, className }))
      }
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      {...props}
    >
      {loading ? (
        <>
          <Spinner />
          {loadingText}
        </>
      ) : (
        children
      )}
    </ButtonPrimitive>
  );
}

export { Button, buttonVariants };
