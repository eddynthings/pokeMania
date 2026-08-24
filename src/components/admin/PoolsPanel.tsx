"use client";

import { Cards } from "@phosphor-icons/react";
import { Panel } from "@/components/ui";
import {
  MIXED_DRAW_MODES,
  TCG_POOLS,
  type MixedDrawMode,
  type PoolSettings,
  type TcgPool,
} from "@/lib/settings";
import { CheckboxPill, Field, RadioPill, SaveButton, SectionHeader, ToggleRow } from "./Fields";

export default function PoolsPanel({
  pools,
  onChange,
  onSave,
  dirty,
}: {
  pools: PoolSettings;
  onChange: (next: PoolSettings) => void;
  onSave: () => Promise<void>;
  dirty: boolean;
}) {
  const toggle = (id: TcgPool) => {
    const on = pools.enabled.includes(id);
    // Refuse to empty the list: a machine with no pool has nothing to draw.
    if (on && pools.enabled.length === 1) return;
    onChange({
      ...pools,
      enabled: on ? pools.enabled.filter((p) => p !== id) : [...pools.enabled, id],
    });
  };

  return (
    <Panel>
      <SectionHeader
        icon={<Cards size={19} weight="duotone" />}
        title="TCG pools"
        blurb="Which games your inventory is drawn from, and how a mixed machine picks between them."
      />

      <Field
        label="Enabled games"
        hint="At least one game must stay on. Turning a game off hides its stock from every machine."
      >
        <div className="grid gap-2.5 sm:grid-cols-2">
          {TCG_POOLS.map((p) => (
            <CheckboxPill
              key={p.id}
              checked={pools.enabled.includes(p.id)}
              onChange={() => toggle(p.id)}
              label={p.label}
            />
          ))}
        </div>
      </Field>

      <div className="mt-5">
        <ToggleRow
          label="Mixed Variety"
          hint="Let a single machine pull across every enabled game instead of sticking to one."
          checked={pools.mixedVariety}
          onChange={(mixedVariety) => onChange({ ...pools, mixedVariety })}
        />
      </div>

      {pools.mixedVariety && (
        <div className="mt-4 animate-popin">
          <Field label="Draw mode" hint="Applies only while Mixed Variety is on.">
            <div className="grid gap-2.5 sm:grid-cols-2">
              {MIXED_DRAW_MODES.map((m) => (
                <RadioPill
                  key={m.id}
                  name="mixed-draw-mode"
                  checked={pools.mixedDrawMode === m.id}
                  onChange={() => onChange({ ...pools, mixedDrawMode: m.id as MixedDrawMode })}
                  label={m.label}
                  hint={m.help}
                />
              ))}
            </div>
          </Field>
        </div>
      )}

      <div className="mt-5 border-t border-hair pt-4">
        <SaveButton dirty={dirty} onSave={onSave} label="Save pools" />
      </div>
    </Panel>
  );
}
