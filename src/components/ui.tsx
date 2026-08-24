"use client";

import type { ComponentProps, ReactNode } from "react";

export function cx(...parts: (string | false | null | undefined)[]) {
  return parts.filter(Boolean).join(" ");
}

const BTN_BASE =
  "inline-flex items-center justify-center gap-2 rounded-full font-semibold " +
  "transition-[transform,box-shadow,background-color,border-color] duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] " +
  "disabled:opacity-45 disabled:cursor-not-allowed " +
  "not-disabled:hover:-translate-y-px not-disabled:active:scale-[0.98]";

const BTN_VARIANT = {
  default:
    "bg-surface text-ink border border-hair shadow-lift1 not-disabled:hover:shadow-lift2 not-disabled:hover:border-hair-strong",
  primary:
    "bg-accent text-white border border-transparent shadow-[0_10px_22px_-10px_rgba(178,59,51,0.7)] not-disabled:hover:bg-accent-deep",
  ghost:
    "bg-transparent text-ink-soft border border-transparent not-disabled:hover:bg-sunk",
  onDark:
    "bg-white/10 text-white border border-white/20 backdrop-blur-md not-disabled:hover:bg-white/20",
} as const;

const BTN_SIZE = {
  md: "px-[18px] py-2.5 text-sm",
  lg: "px-6 py-3.5 text-[15px]",
} as const;

export function Button({
  variant = "default",
  size = "md",
  full,
  className,
  children,
  ...rest
}: ComponentProps<"button"> & {
  variant?: keyof typeof BTN_VARIANT;
  size?: keyof typeof BTN_SIZE;
  full?: boolean;
}) {
  return (
    <button
      className={cx(BTN_BASE, BTN_VARIANT[variant], BTN_SIZE[size], full && "w-full", className)}
      {...rest}
    >
      {children}
    </button>
  );
}

const CHIP_BASE =
  "inline-flex items-center gap-[7px] whitespace-nowrap rounded-full border px-3.5 py-2 " +
  "text-[13px] font-semibold shadow-lift1";

export function Chip({
  tone = "neutral",
  className,
  children,
  ...rest
}: ComponentProps<"span"> & { tone?: "neutral" | "accent" }) {
  return (
    <span
      className={cx(
        CHIP_BASE,
        tone === "accent"
          ? "border-accent-line bg-accent-wash text-accent-deep"
          : "border-hair bg-surface text-ink-soft",
        className
      )}
      {...rest}
    >
      {children}
    </span>
  );
}

export function ChipButton({ className, children, ...rest }: ComponentProps<"button">) {
  return (
    <button
      className={cx(
        CHIP_BASE,
        "border-hair bg-surface text-ink-soft",
        "transition-[transform,box-shadow,border-color] duration-300 ease-[cubic-bezier(0.16,1,0.3,1)]",
        "hover:-translate-y-px hover:border-hair-strong hover:shadow-lift2 active:scale-[0.98]",
        className
      )}
      {...rest}
    >
      {children}
    </button>
  );
}

export function Panel({
  className,
  children,
  ...rest
}: ComponentProps<"section">) {
  return (
    <section
      className={cx(
        "mb-4 rounded-panel bg-surface p-5 shadow-lift2 animate-rise sm:p-7",
        className
      )}
      {...rest}
    >
      {children}
    </section>
  );
}

export function SummaryRow({
  label,
  value,
  total,
}: {
  label: ReactNode;
  value: ReactNode;
  total?: boolean;
}) {
  return (
    <div
      className={cx(
        "flex items-center justify-between gap-3 border-b border-hair py-3 last:border-b-0",
        total ? "pt-4 text-[19px] font-extrabold tracking-tight" : "text-[14.5px]"
      )}
    >
      <span className={total ? "" : "text-ink-soft"}>{label}</span>
      <span className={cx("tabular-nums", !total && "font-semibold")}>{value}</span>
    </div>
  );
}

export function EmptyState({
  art,
  title,
  body,
}: {
  art: ReactNode;
  title: string;
  body: string;
}) {
  return (
    <div className="px-5 py-10 text-center">
      <div className="mb-3.5 grid place-items-center opacity-35">{art}</div>
      <h4 className="mb-1.5 text-[15.5px] font-bold">{title}</h4>
      <p className="mx-auto max-w-[40ch] text-[13.5px] leading-relaxed text-ink-faint">{body}</p>
    </div>
  );
}
