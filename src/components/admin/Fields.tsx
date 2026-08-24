"use client";

import { useCallback, useId, useRef, useState, type ComponentProps, type ReactNode } from "react";
import { CheckCircle, WarningCircle } from "@phosphor-icons/react";
import { Button, cx } from "@/components/ui";

/* ---------------------------------------------------------------------------
   Form primitives for the merchant admin.
   Labels always sit above their control, helper text below it.
   --------------------------------------------------------------------------- */

export const INPUT_BASE =
  "w-full rounded-2xl border border-hair bg-surface-2 px-3.5 py-2.5 text-[14.5px] " +
  "text-ink shadow-lift1 outline-none placeholder:text-ink-faint " +
  "transition-[border-color,background-color] duration-200 " +
  "hover:border-hair-strong focus:border-hair-strong focus:bg-surface " +
  "disabled:opacity-50 disabled:cursor-not-allowed";

/** Stable across server and client render, so labels never mismatch. */
function useAutoId(prefix: string) {
  return `${prefix}${useId()}`;
}

export function Field({
  label,
  hint,
  htmlFor,
  className,
  children,
}: {
  label: ReactNode;
  hint?: ReactNode;
  htmlFor?: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={cx("min-w-0", className)}>
      <label
        htmlFor={htmlFor}
        className="mb-1.5 block text-[11px] font-bold uppercase tracking-[0.13em] text-ink-faint"
      >
        {label}
      </label>
      {children}
      {hint ? <p className="mt-1.5 text-[12.5px] leading-snug text-ink-faint">{hint}</p> : null}
    </div>
  );
}

export function TextInput({
  label,
  hint,
  className,
  ...rest
}: ComponentProps<"input"> & { label: ReactNode; hint?: ReactNode }) {
  const id = useAutoId("txt");
  return (
    <Field label={label} hint={hint} htmlFor={id} className={className}>
      <input id={id} type="text" className={INPUT_BASE} {...rest} />
    </Field>
  );
}

export function NumberInput({
  label,
  hint,
  suffix,
  className,
  ...rest
}: Omit<ComponentProps<"input">, "type"> & {
  label: ReactNode;
  hint?: ReactNode;
  suffix?: string;
}) {
  const id = useAutoId("num");
  return (
    <Field label={label} hint={hint} htmlFor={id} className={className}>
      <div className="relative">
        <input
          id={id}
          type="number"
          inputMode="decimal"
          className={cx(INPUT_BASE, "tabular-nums", suffix && "pr-12")}
          {...rest}
        />
        {suffix ? (
          <span className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-[12.5px] font-semibold text-ink-faint">
            {suffix}
          </span>
        ) : null}
      </div>
    </Field>
  );
}

export function SelectInput({
  label,
  hint,
  options,
  className,
  ...rest
}: Omit<ComponentProps<"select">, "children"> & {
  label: ReactNode;
  hint?: ReactNode;
  options: { value: string; label: string }[];
}) {
  const id = useAutoId("sel");
  return (
    <Field label={label} hint={hint} htmlFor={id} className={className}>
      <select id={id} className={cx(INPUT_BASE, "appearance-none pr-9")} {...rest}>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </Field>
  );
}

/** Checkbox and radio share the same pill so groups read as one control set. */
function OptionPill({
  type,
  checked,
  onChange,
  name,
  label,
  hint,
}: {
  type: "checkbox" | "radio";
  checked: boolean;
  onChange: () => void;
  name?: string;
  label: ReactNode;
  hint?: ReactNode;
}) {
  return (
    <label
      className={cx(
        "flex cursor-pointer items-start gap-3 rounded-2xl border px-3.5 py-3 shadow-lift1",
        "transition-[background-color,border-color] duration-200",
        checked
          ? "border-accent-line bg-accent-wash"
          : "border-hair bg-surface-2 hover:border-hair-strong"
      )}
    >
      <input
        type={type}
        name={name}
        checked={checked}
        onChange={onChange}
        className="mt-0.5 size-4 shrink-0 accent-accent"
      />
      <span className="min-w-0">
        <span
          className={cx(
            "block text-[14px] font-semibold",
            checked ? "text-accent-deep" : "text-ink"
          )}
        >
          {label}
        </span>
        {hint ? (
          <span className="mt-0.5 block text-[12.5px] leading-snug text-ink-faint">{hint}</span>
        ) : null}
      </span>
    </label>
  );
}

export function CheckboxPill(props: {
  checked: boolean;
  onChange: () => void;
  label: ReactNode;
  hint?: ReactNode;
}) {
  return <OptionPill type="checkbox" {...props} />;
}

export function RadioPill(props: {
  name: string;
  checked: boolean;
  onChange: () => void;
  label: ReactNode;
  hint?: ReactNode;
}) {
  return <OptionPill type="radio" {...props} />;
}

/** Switch styled row: label and helper on the left, control on the right. */
export function ToggleRow({
  label,
  hint,
  checked,
  onChange,
}: {
  label: ReactNode;
  hint?: ReactNode;
  checked: boolean;
  onChange: (next: boolean) => void;
}) {
  return (
    <div className="flex items-center justify-between gap-4 rounded-2xl border border-hair bg-surface-2 px-3.5 py-3 shadow-lift1">
      <span className="min-w-0">
        <span className="block text-[14px] font-semibold">{label}</span>
        {hint ? (
          <span className="mt-0.5 block text-[12.5px] leading-snug text-ink-faint">{hint}</span>
        ) : null}
      </span>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={cx(
          "relative h-6 w-11 shrink-0 rounded-full border transition-colors duration-200",
          checked ? "border-transparent bg-accent" : "border-hair bg-sunk"
        )}
      >
        <span className="sr-only">{typeof label === "string" ? label : "Toggle"}</span>
        <span
          className={cx(
            "absolute top-0.5 size-5 rounded-full bg-white shadow-lift1 transition-[left] duration-200 ease-[cubic-bezier(0.16,1,0.3,1)]",
            checked ? "left-[22px]" : "left-0.5"
          )}
        />
      </button>
    </div>
  );
}

export function SectionHeader({
  icon,
  title,
  blurb,
  right,
}: {
  icon: ReactNode;
  title: string;
  blurb: string;
  right?: ReactNode;
}) {
  return (
    <div className="mb-5 flex flex-wrap items-start justify-between gap-3 border-b border-hair pb-4">
      <div className="flex min-w-0 items-start gap-3">
        <span className="grid size-9 shrink-0 place-items-center rounded-full bg-accent-wash text-accent-deep inset-ring inset-ring-accent-line">
          {icon}
        </span>
        <div className="min-w-0">
          <h2 className="text-[17px] font-extrabold tracking-tight">{title}</h2>
          <p className="mt-0.5 max-w-[62ch] text-[13px] leading-snug text-ink-faint">{blurb}</p>
        </div>
      </div>
      {right ? <div className="flex shrink-0 items-center gap-2">{right}</div> : null}
    </div>
  );
}

export type SaveStatus = "idle" | "saving" | "saved" | "error";

/**
 * Owns its own save lifecycle so each panel reports independently. The saved
 * flash clears itself, and an error stays until the next attempt.
 */
export function SaveButton({
  dirty,
  onSave,
  label = "Save changes",
}: {
  dirty: boolean;
  onSave: () => Promise<void>;
  label?: string;
}) {
  const [status, setStatus] = useState<SaveStatus>("idle");
  const [message, setMessage] = useState("");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const run = useCallback(async () => {
    if (timer.current) clearTimeout(timer.current);
    setStatus("saving");
    setMessage("");
    try {
      await onSave();
      setStatus("saved");
      timer.current = setTimeout(() => setStatus("idle"), 2400);
    } catch (e) {
      setStatus("error");
      setMessage(e instanceof Error ? e.message : String(e));
    }
  }, [onSave]);

  return (
    <div className="flex flex-wrap items-center justify-end gap-3">
      <span
        aria-live="polite"
        className={cx(
          "flex items-center gap-1.5 text-[12.5px] font-semibold",
          status === "error" ? "text-accent-deep" : "text-ink-faint"
        )}
      >
        {status === "saving" && "Saving..."}
        {status === "saved" && (
          <>
            <CheckCircle size={15} weight="fill" className="text-good" />
            <span className="text-good">Saved</span>
          </>
        )}
        {status === "error" && (
          <>
            <WarningCircle size={15} weight="fill" />
            <span className="max-w-[34ch] truncate" title={message}>
              {message || "Could not save"}
            </span>
          </>
        )}
        {status === "idle" && dirty && "Unsaved changes"}
      </span>
      <Button
        type="button"
        variant={dirty ? "primary" : "default"}
        disabled={!dirty || status === "saving"}
        onClick={run}
      >
        {status === "saving" ? "Saving..." : label}
      </Button>
    </div>
  );
}
