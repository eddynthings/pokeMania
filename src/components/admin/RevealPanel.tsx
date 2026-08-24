"use client";

import { Sparkle } from "@phosphor-icons/react";
import { Panel } from "@/components/ui";
import { REVEAL_ANIMATIONS, type RevealAnimation, type RevealSettings } from "@/lib/settings";
import { Field, SaveButton, SectionHeader, SelectInput } from "./Fields";

const ANIMATION_OPTIONS = REVEAL_ANIMATIONS.map((a) => ({ value: a.id, label: a.label }));

const ANIMATION_HELP: Record<RevealAnimation, string> = {
  "chrome-spin": "A chrome foil pack spins while the card is claimed, then bursts open.",
  instant: "The card appears the moment the server confirms it. Fastest, least drama.",
  fade: "A short cross fade into the card. Quiet, and easy on motion sensitive players.",
};

export default function RevealPanel({
  reveal,
  onChange,
  onSave,
  dirty,
}: {
  reveal: RevealSettings;
  onChange: (next: RevealSettings) => void;
  onSave: () => Promise<void>;
  dirty: boolean;
}) {
  return (
    <Panel>
      <SectionHeader
        icon={<Sparkle size={19} weight="duotone" />}
        title="Reveal settings"
        blurb="How many cards a single spin hands over, and how that moment plays out on screen."
      />

      <div className="grid gap-5 md:grid-cols-2">
        <Field
          label={`Cards per reveal: ${reveal.cardsPerReveal}`}
          hint="Each extra card is drawn and priced separately, so the release matrix still applies to every one of them."
        >
          <div className="flex items-center gap-3.5">
            <input
              type="range"
              min={1}
              max={10}
              step={1}
              value={reveal.cardsPerReveal}
              aria-label="Cards per reveal"
              onChange={(e) =>
                onChange({ ...reveal, cardsPerReveal: Number(e.currentTarget.value) })
              }
              className="h-1.5 w-full cursor-pointer appearance-none rounded-full bg-sunk accent-accent"
            />
            <span className="grid size-10 shrink-0 place-items-center rounded-2xl border border-hair bg-surface-2 text-[15px] font-extrabold tabular-nums shadow-lift1">
              {reveal.cardsPerReveal}
            </span>
          </div>
          <div className="mt-1.5 flex justify-between text-[11px] font-semibold tabular-nums text-ink-faint">
            <span>1</span>
            <span>10</span>
          </div>
        </Field>

        <SelectInput
          label="Animation"
          value={reveal.animation}
          options={ANIMATION_OPTIONS}
          hint={ANIMATION_HELP[reveal.animation]}
          onChange={(e) =>
            onChange({ ...reveal, animation: e.currentTarget.value as RevealAnimation })
          }
        />
      </div>

      <div className="mt-5 border-t border-hair pt-4">
        <SaveButton dirty={dirty} onSave={onSave} label="Save reveal settings" />
      </div>
    </Panel>
  );
}
