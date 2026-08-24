"use client";

import { Palette } from "@phosphor-icons/react";
import { Button, Panel } from "@/components/ui";
import type { ColourScheme } from "@/lib/settings";
import { Field, INPUT_BASE, SaveButton, SectionHeader } from "./Fields";

const SWATCHES: { key: keyof ColourScheme; label: string; hint: string }[] = [
  { key: "accent", label: "Accent", hint: "Buttons, active chips and focus rings." },
  { key: "surface", label: "Surface", hint: "Panels and cards that float over the stage." },
  { key: "ink", label: "Ink", hint: "Body text. Keep it off black for a softer read." },
];

/** Accepts #rgb and #rrggbb. The native colour input needs the long form. */
function toLongHex(value: string): string {
  const v = value.trim();
  if (/^#[0-9a-fA-F]{6}$/.test(v)) return v.toLowerCase();
  if (/^#[0-9a-fA-F]{3}$/.test(v)) {
    return `#${v[1]}${v[1]}${v[2]}${v[2]}${v[3]}${v[3]}`.toLowerCase();
  }
  return "#ffffff";
}

export default function ColoursPanel({
  colours,
  onChange,
  onSave,
  dirty,
}: {
  colours: ColourScheme;
  onChange: (next: ColourScheme) => void;
  onSave: () => Promise<void>;
  dirty: boolean;
}) {
  const set = (key: keyof ColourScheme, value: string) => onChange({ ...colours, [key]: value });

  return (
    <Panel>
      <SectionHeader
        icon={<Palette size={19} weight="duotone" />}
        title="Colour scheme"
        blurb="Three colours carry the whole storefront. One accent, one surface, one ink."
        right={
          // A disabled button swallows pointer events, so the tooltip has to
          // live on a wrapper for it to appear on hover.
          <span
            className="inline-block"
            title="Needs the Shopify Admin API connection"
            aria-label="Needs the Shopify Admin API connection"
          >
            <Button type="button" disabled>
              Match my Shopify theme
            </Button>
          </span>
        }
      />

      <div className="grid gap-4 md:grid-cols-3">
        {SWATCHES.map((s) => (
          <Field key={s.key} label={s.label} hint={s.hint}>
            <div className="flex items-center gap-2.5">
              <input
                type="color"
                value={toLongHex(colours[s.key])}
                onChange={(e) => set(s.key, e.currentTarget.value)}
                aria-label={`${s.label} colour picker`}
                className="size-11 shrink-0 cursor-pointer rounded-2xl border border-hair bg-surface-2 p-1 shadow-lift1"
              />
              <input
                className={`${INPUT_BASE} font-mono uppercase`}
                value={colours[s.key]}
                spellCheck={false}
                aria-label={`${s.label} colour hex value`}
                onChange={(e) => set(s.key, e.currentTarget.value)}
              />
            </div>
          </Field>
        ))}
      </div>

      <div
        className="mt-5 rounded-card border border-hair p-4 shadow-lift1"
        style={{ background: colours.surface }}
      >
        <p
          className="mb-3 text-[11px] font-bold uppercase tracking-[0.13em]"
          style={{ color: colours.ink, opacity: 0.55 }}
        >
          Live preview
        </p>
        <div className="flex flex-wrap items-center gap-3">
          {SWATCHES.map((s) => (
            <span key={s.key} className="flex items-center gap-2">
              <span
                className="size-8 rounded-full border border-hair shadow-lift1"
                style={{ background: colours[s.key] }}
              />
              <span className="text-[12.5px] font-semibold" style={{ color: colours.ink }}>
                {s.label}
              </span>
            </span>
          ))}
          <span
            className="ml-auto rounded-full px-[18px] py-2.5 text-sm font-semibold text-white shadow-lift2"
            style={{ background: colours.accent }}
          >
            Spend a credit
          </span>
        </div>
        <p className="mt-3 text-[13.5px]" style={{ color: colours.ink }}>
          Pick a machine, spend a credit, rip a mystery pack.
        </p>
      </div>

      <p className="mt-3 text-[12.5px] text-ink-faint">
        Shopify theme matching is not wired up yet. It needs the Shopify Admin API connection before
        it can read your published theme colours.
      </p>

      <div className="mt-5 border-t border-hair pt-4">
        <SaveButton dirty={dirty} onSave={onSave} label="Save colours" />
      </div>
    </Panel>
  );
}
