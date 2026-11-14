"use client";

import * as React from "react";
import * as LabelPrimitive from "@radix-ui/react-label";
import { cn } from "@/lib/utils";

function Label({ className, ...props }: React.ComponentProps<typeof LabelPrimitive.Root>) {
  return <LabelPrimitive.Root data-slot="label" className={cn("text-sm font-medium leading-none select-none peer-disabled:cursor-not-allowed peer-disabled:opacity-50", className)} {...props} />;
}

/** Label + control + help/error text, the standard form row. */
function Field({ label, htmlFor, error, hint, required, children, className }: { label: React.ReactNode; htmlFor?: string; error?: string; hint?: React.ReactNode; required?: boolean; children: React.ReactNode; className?: string }) {
  // When the caller passes a single control without an id, generate one so the label is programmatically
  // associated (screen readers, click-to-focus, browser automation) without every form having to wire ids.
  type ControlProps = { id?: string; "aria-describedby"?: string; "aria-invalid"?: boolean };
  const generated = React.useId();
  const single = React.Children.count(children) === 1 ? React.Children.only(children) : null;
  const only = React.isValidElement<ControlProps>(single) ? single : null;
  const id = htmlFor ?? only?.props.id ?? (only ? generated : undefined);
  const messageId = error || hint ? `${id ?? generated}-msg` : undefined;
  const control = only && !only.props.id && !htmlFor ? React.cloneElement<ControlProps>(only, { id, "aria-describedby": messageId, "aria-invalid": error ? true : undefined }) : children;
  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      <Label htmlFor={id} className="text-muted-foreground">
        {label}
        {required ? <span className="ml-0.5 text-destructive">*</span> : null}
      </Label>
      {control}
      {error ? (
        <p id={messageId} role="alert" className="text-xs text-red-300">
          {error}
        </p>
      ) : hint ? (
        <p id={messageId} className="text-xs text-muted-foreground">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

export { Label, Field };
