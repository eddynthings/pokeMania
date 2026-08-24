"use client";

import { useEffect, useState } from "react";
import { ArrowsClockwise, ImageSquare, WarningCircle } from "@phosphor-icons/react";
import { Button, EmptyState, Panel, cx } from "@/components/ui";
import { DEFAULT_MACHINE_IMAGE, type MachineSetting } from "@/lib/settings";
import { Field, INPUT_BASE, SaveButton, SectionHeader } from "./Fields";

/**
 * Preview thumbnail.
 *
 * A merchant will paste a URL that is wrong at least once, so the failure is a
 * first class state: the tile falls back to a labelled placeholder instead of
 * a broken image glyph, and reloads when the URL changes.
 */
function Thumb({ src, alt }: { src: string; alt: string }) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  const empty = src.trim() === "";

  return (
    <div
      className={cx(
        "grid size-[92px] shrink-0 place-items-center overflow-hidden rounded-card border shadow-lift1",
        failed || empty ? "border-accent-line bg-accent-wash" : "border-hair bg-sunk"
      )}
    >
      {failed || empty ? (
        <span className="px-1 text-center text-[10px] font-bold uppercase leading-tight tracking-[0.1em] text-accent-deep">
          {empty ? (
            <ImageSquare size={22} weight="duotone" />
          ) : (
            <>
              <WarningCircle size={20} weight="duotone" />
              <span className="mt-1 block">No image</span>
            </>
          )}
        </span>
      ) : (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={src}
          alt={alt}
          className="size-full object-contain p-1.5"
          onError={() => setFailed(true)}
          draggable={false}
        />
      )}
    </div>
  );
}

export default function BrandingPanel({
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
  const setImage = (index: number, imageUrl: string) => {
    onChange(machines.map((m, i) => (i === index ? { ...m, imageUrl } : m)));
  };

  return (
    <Panel>
      <SectionHeader
        icon={<ImageSquare size={19} weight="duotone" />}
        title="Branding"
        blurb="The image a player clicks to play each machine. Leave it on the bundled card pack, or point at your own artwork."
      />

      {machines.length === 0 ? (
        <EmptyState
          art={<ImageSquare size={40} weight="duotone" />}
          title="Nothing to brand yet"
          body="Add a machine first, then give it artwork here."
        />
      ) : (
        <div className="grid gap-3">
          {machines.map((m, i) => {
            const isDefault = m.imageUrl === DEFAULT_MACHINE_IMAGE;
            return (
              <div
                key={i}
                className="flex flex-col gap-4 rounded-card border border-hair bg-surface-2 p-4 shadow-lift1 md:flex-row md:items-start"
              >
                <Thumb src={m.imageUrl} alt={`${m.name} artwork preview`} />

                <div className="min-w-0 flex-1">
                  <p className="mb-2 text-[14px] font-bold tracking-tight">
                    {m.name || `Machine ${i + 1}`}
                  </p>
                  <Field
                    label="Image URL"
                    hint={
                      isDefault
                        ? "Currently using the bundled card pack artwork."
                        : "Absolute URL or a path served from this app, for example /machine.png"
                    }
                  >
                    <input
                      className={INPUT_BASE}
                      value={m.imageUrl}
                      placeholder="https://cdn.example.com/pack.png"
                      onChange={(e) => setImage(i, e.currentTarget.value)}
                    />
                  </Field>
                  <div className="mt-2.5">
                    <Button
                      type="button"
                      variant="ghost"
                      disabled={isDefault}
                      onClick={() => setImage(i, DEFAULT_MACHINE_IMAGE)}
                    >
                      <ArrowsClockwise size={15} weight="bold" />
                      Reset to card pack
                    </Button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <div className="mt-5 border-t border-hair pt-4">
        <SaveButton dirty={dirty} onSave={onSave} label="Save branding" />
      </div>
    </Panel>
  );
}
