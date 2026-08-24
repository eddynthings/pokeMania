"use client";

import type { Icon } from "@phosphor-icons/react";
import {
  BookOpen,
  Coins,
  Crown,
  Gauge,
  Image as ImageIcon,
  Palette,
  Prohibit,
  Sparkle,
  Stack,
  Storefront,
} from "@phosphor-icons/react";
import { cx } from "@/components/ui";

export type SectionId =
  | "guide"
  | "credits"
  | "machines"
  | "branding"
  | "colours"
  | "reveal"
  | "pools"
  | "chase"
  | "blacklist"
  | "matrix";

export interface SectionDef {
  id: SectionId;
  label: string;
  blurb: string;
  Icon: Icon;
}

export const SECTIONS: SectionDef[] = [
  { id: "guide", label: "How it works", blurb: "Plain English guide", Icon: BookOpen },
  { id: "credits", label: "Credits", blurb: "Naming and pricing", Icon: Coins },
  { id: "machines", label: "Machines", blurb: "Cabinets and pools", Icon: Storefront },
  { id: "branding", label: "Branding", blurb: "Artwork players click", Icon: ImageIcon },
  { id: "colours", label: "Colour scheme", blurb: "Popups and buttons", Icon: Palette },
  { id: "reveal", label: "Reveal", blurb: "Cards per pull, animation", Icon: Sparkle },
  { id: "pools", label: "TCG pools", blurb: "Games and mixing", Icon: Stack },
  { id: "chase", label: "Chase card", blurb: "Featured prize", Icon: Crown },
  { id: "blacklist", label: "Blacklist", blurb: "Stock held back", Icon: Prohibit },
  { id: "matrix", label: "Release matrix", blurb: "Odds and margin", Icon: Gauge },
];

/**
 * Section switcher.
 *
 * Only one section renders at a time, so the page stops being one long scroll.
 * A dot marks sections with unsaved edits, because navigating away from a
 * half finished panel would otherwise hide the fact that work is pending.
 */
export default function AdminNav({
  active,
  onSelect,
  dirty,
}: {
  active: SectionId;
  onSelect: (id: SectionId) => void;
  dirty: Partial<Record<SectionId, boolean>>;
}) {
  return (
    <nav aria-label="Settings sections" className="lg:sticky lg:top-[86px] lg:self-start">
      {/* Horizontal strip on small screens, rail on large. */}
      <ul
        className={cx(
          "flex gap-1.5 overflow-x-auto pb-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden",
          "lg:flex-col lg:gap-1 lg:overflow-visible lg:pb-0"
        )}
      >
        {SECTIONS.map((s) => {
          const on = s.id === active;
          const isDirty = Boolean(dirty[s.id]);
          return (
            <li key={s.id} className="shrink-0 lg:shrink">
              <button
                type="button"
                aria-current={on ? "page" : undefined}
                onClick={() => onSelect(s.id)}
                className={cx(
                  "group flex w-full items-center gap-2.5 rounded-full px-3.5 py-2.5 text-left",
                  "transition-[background-color,color,transform] duration-300 ease-[cubic-bezier(0.16,1,0.3,1)]",
                  "active:scale-[0.98] lg:rounded-card",
                  on
                    ? "bg-ink text-white"
                    : "text-ink-soft hover:bg-sunk hover:text-ink"
                )}
              >
                <s.Icon
                  size={17}
                  weight="duotone"
                  className={cx("shrink-0", on ? "text-white" : "text-ink-faint")}
                />
                <span className="min-w-0 flex-1">
                  <span className="block whitespace-nowrap text-[13.5px] font-semibold leading-tight">
                    {s.label}
                  </span>
                  <span
                    className={cx(
                      "mt-0.5 hidden whitespace-nowrap text-[11px] leading-tight lg:block",
                      on ? "text-white/60" : "text-ink-faint"
                    )}
                  >
                    {s.blurb}
                  </span>
                </span>
                {isDirty && (
                  <span
                    title="Unsaved changes"
                    aria-label="Unsaved changes"
                    className={cx(
                      "size-2 shrink-0 rounded-full",
                      on ? "bg-white" : "bg-accent"
                    )}
                  />
                )}
              </button>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
