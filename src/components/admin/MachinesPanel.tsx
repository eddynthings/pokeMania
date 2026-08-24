"use client";

import { Plus, Storefront, Trash } from "@phosphor-icons/react";
import { Button, EmptyState, Panel } from "@/components/ui";
import { TCG_POOLS, DEFAULT_MACHINE_IMAGE, type MachineSetting } from "@/lib/settings";
import { Field, SaveButton, SectionHeader, SelectInput, TextInput, INPUT_BASE } from "./Fields";

const POOL_OPTIONS = TCG_POOLS.map((p) => ({ value: p.id, label: p.label }));

function freshId(existing: MachineSetting[]): string {
  let n = existing.length + 1;
  const taken = new Set(existing.map((m) => m.id));
  while (taken.has(`machine-${n}`)) n += 1;
  return `machine-${n}`;
}

export default function MachinesPanel({
  machines,
  onChange,
  onSave,
  dirty,
}: {
  machines: MachineSetting[];
  onChange: (next: MachineSetting[]) => void;
  onSave: () => Promise<void>;
  dirty: boolean;
}) {
  const patch = (index: number, part: Partial<MachineSetting>) => {
    onChange(machines.map((m, i) => (i === index ? { ...m, ...part } : m)));
  };

  const add = () => {
    onChange([
      ...machines,
      {
        id: freshId(machines),
        name: `New machine ${machines.length + 1}`,
        tagline: "Set a tagline",
        pool: "pokemon",
        imageUrl: DEFAULT_MACHINE_IMAGE,
      },
    ]);
  };

  return (
    <Panel>
      <SectionHeader
        icon={<Storefront size={19} weight="duotone" />}
        title="Machines"
        blurb="Every cabinet on the arcade floor. The pool decides which game a cabinet pulls from."
        right={
          <Button type="button" onClick={add}>
            <Plus size={15} weight="bold" />
            Add machine
          </Button>
        }
      />

      {machines.length === 0 ? (
        <EmptyState
          art={<Storefront size={40} weight="duotone" />}
          title="No machines yet"
          body="Add at least one cabinet, otherwise the arcade floor has nothing for players to click."
        />
      ) : (
        <div className="grid gap-3">
          {machines.map((m, i) => (
            // Keyed by position on purpose: the id is itself editable here, so
            // keying by it would remount the row on every keystroke.
            <div
              key={i}
              className="rounded-card border border-hair bg-surface-2 p-4 shadow-lift1"
            >
              <div className="mb-3 flex items-center justify-between gap-3">
                <span className="text-[11px] font-bold uppercase tracking-[0.13em] text-ink-faint">
                  Machine {i + 1}
                </span>
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => onChange(machines.filter((_, j) => j !== i))}
                  aria-label={`Remove ${m.name}`}
                  title={`Remove ${m.name}`}
                >
                  <Trash size={15} weight="duotone" />
                  Remove
                </Button>
              </div>

              <div className="grid gap-3 md:grid-cols-3">
                <TextInput
                  label="Display name"
                  value={m.name}
                  placeholder="Fumble to Flex"
                  onChange={(e) => patch(i, { name: e.currentTarget.value })}
                />
                <TextInput
                  label="Tagline"
                  value={m.tagline}
                  placeholder="Have a Ripping Time"
                  onChange={(e) => patch(i, { tagline: e.currentTarget.value })}
                />
                <SelectInput
                  label="Draws from"
                  value={m.pool}
                  options={POOL_OPTIONS}
                  onChange={(e) =>
                    patch(i, { pool: e.currentTarget.value as MachineSetting["pool"] })
                  }
                />
              </div>

              <div className="mt-3">
                <Field
                  label="Machine id"
                  hint="Used in spin records and analytics. Keep it stable once players have used the cabinet."
                >
                  <input
                    className={INPUT_BASE}
                    value={m.id}
                    onChange={(e) => patch(i, { id: e.currentTarget.value })}
                  />
                </Field>
              </div>
            </div>
          ))}
        </div>
      )}

      <div className="mt-5 border-t border-hair pt-4">
        <SaveButton dirty={dirty} onSave={onSave} label="Save machines" />
      </div>
    </Panel>
  );
}
