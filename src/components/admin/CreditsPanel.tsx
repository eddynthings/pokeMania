"use client";

import { useRef, useState } from "react";
import { Coins, Plus, Trash, UploadSimple, X } from "@phosphor-icons/react";
import { Button, Panel, cx } from "@/components/ui";
import type { CreditPackSetting, CurrencySettings } from "@/lib/settings";
import { fmtUsd } from "@/lib/shipping";

/**
 * What a play is called, what it costs, and what you get.
 *
 * The packs here are not cosmetic. The server prices every purchase from this
 * list, so the numbers set here are what the whole economy is measured against.
 */
export default function CreditsPanel({
  currency,
  packs,
  onChange,
  onSave,
  dirty,
}: {
  currency: CurrencySettings;
  packs: CreditPackSetting[];
  onChange: (next: { currency: CurrencySettings; packs: CreditPackSetting[] }) => void;
  onSave: () => Promise<void>;
  dirty: boolean;
}) {
  const [state, setState] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [err, setErr] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const setCurrency = (patch: Partial<CurrencySettings>) =>
    onChange({ currency: { ...currency, ...patch }, packs });
  const setPacks = (next: CreditPackSetting[]) => onChange({ currency, packs: next });

  const patchPack = (i: number, patch: Partial<CreditPackSetting>) =>
    setPacks(packs.map((p, n) => (n === i ? { ...p, ...patch } : p)));

  const addPack = () =>
    setPacks([
      ...packs,
      {
        id: `pack-${packs.length + 1}`,
        label: `Pack ${packs.length + 1}`,
        priceUsd: 9.99,
        credits: 2,
        badge: "",
      },
    ]);

  const upload = async (file: File) => {
    setUploading(true);
    setErr(null);
    try {
      const dataUrl = await new Promise<string>((res, rej) => {
        const r = new FileReader();
        r.onload = () => res(String(r.result));
        r.onerror = () => rej(new Error("Could not read that file."));
        r.readAsDataURL(file);
      });
      const r = await fetch("/api/upload", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ dataUrl }),
      });
      const body = await r.json();
      if (!r.ok) throw new Error(body.error ?? `Upload failed with ${r.status}`);
      setCurrency({ iconUrl: body.url });
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const save = async () => {
    setState("saving");
    setErr(null);
    try {
      await onSave();
      setState("saved");
      setTimeout(() => setState("idle"), 1800);
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
      setState("error");
    }
  };

  const cheapest = packs.reduce(
    (m, p) => Math.min(m, p.priceUsd / Math.max(1, p.credits)),
    Infinity
  );

  return (
    <Panel>
      <div className="mb-1 flex items-center gap-2.5">
        <span className="grid size-9 place-items-center rounded-full bg-accent-wash text-accent-deep">
          <Coins size={19} weight="duotone" />
        </span>
        <h3 className="text-lg font-bold tracking-tight">Credits</h3>
      </div>
      <p className="mb-5 max-w-[62ch] text-[13px] leading-relaxed text-ink-soft">
        Rename credits to whatever suits your shop, give them an icon, and set what each bundle
        costs. Players never see the word credit unless you use it.
      </p>

      {/* Naming and icon */}
      <div className="mb-5 rounded-card border border-hair bg-surface-2 p-4">
        <p className="mb-3 text-[13px] font-bold">What you call them</p>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block">
            <span className="mb-1 block text-[11.5px] font-semibold text-ink-soft">One of them</span>
            <input
              value={currency.singular}
              onChange={(e) => setCurrency({ singular: e.currentTarget.value })}
              placeholder="credit"
              className="w-full rounded-full border border-hair bg-surface px-3.5 py-2 text-sm outline-none focus:border-accent"
            />
          </label>
          <label className="block">
            <span className="mb-1 block text-[11.5px] font-semibold text-ink-soft">
              More than one
            </span>
            <input
              value={currency.plural}
              onChange={(e) => setCurrency({ plural: e.currentTarget.value })}
              placeholder="credits"
              className="w-full rounded-full border border-hair bg-surface px-3.5 py-2 text-sm outline-none focus:border-accent"
            />
          </label>
        </div>

        <p className="mb-2 mt-4 text-[11.5px] font-semibold text-ink-soft">Icon</p>
        <div className="flex flex-wrap items-center gap-3">
          <span className="grid size-12 shrink-0 place-items-center rounded-full border border-hair bg-surface">
            {currency.iconUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={currency.iconUrl}
                alt=""
                className="size-7 rounded-full object-contain"
                onError={(e) => {
                  e.currentTarget.style.opacity = "0.25";
                }}
              />
            ) : (
              <Coins size={22} weight="duotone" className="text-ink-faint" />
            )}
          </span>

          <input
            ref={fileRef}
            type="file"
            accept="image/png,image/jpeg,image/webp,image/gif,image/svg+xml"
            className="hidden"
            onChange={(e) => {
              const f = e.currentTarget.files?.[0];
              if (f) void upload(f);
            }}
          />
          <Button type="button" onClick={() => fileRef.current?.click()} disabled={uploading}>
            <UploadSimple size={16} weight="bold" />
            {uploading ? "Uploading" : "Upload image"}
          </Button>

          <input
            value={currency.iconUrl}
            onChange={(e) => setCurrency({ iconUrl: e.currentTarget.value })}
            placeholder="or paste an image URL"
            className="min-w-[200px] flex-1 rounded-full border border-hair bg-surface px-4 py-2 text-sm outline-none focus:border-accent"
          />
          {currency.iconUrl && (
            <button
              type="button"
              onClick={() => setCurrency({ iconUrl: "" })}
              aria-label="Clear icon"
              className="rounded-full p-2 text-ink-faint hover:bg-sunk hover:text-accent-deep"
            >
              <X size={15} weight="bold" />
            </button>
          )}
        </div>
        <p className="mt-2 text-[11px] leading-relaxed text-ink-faint">
          PNG, JPG, WEBP, GIF or SVG, up to 512KB. A ruby, a gem, a token, whatever fits.
        </p>
      </div>

      {/* Packs */}
      <div className="mb-3 flex items-center justify-between gap-3">
        <p className="text-[13px] font-bold">Bundles players can buy</p>
        <Button type="button" onClick={addPack}>
          <Plus size={15} weight="bold" />
          Add bundle
        </Button>
      </div>

      <div className="grid gap-2.5">
        {packs.map((p, i) => (
          <div key={i} className="rounded-card border border-hair bg-surface-2 p-4">
            <div className="mb-3 flex items-center justify-between gap-3">
              <span className="text-[11px] font-bold uppercase tracking-[0.09em] text-ink-faint">
                Bundle {i + 1}
              </span>
              <button
                type="button"
                disabled={packs.length <= 1}
                onClick={() => setPacks(packs.filter((_, n) => n !== i))}
                className={cx(
                  "inline-flex items-center gap-1.5 rounded-full px-2.5 py-1.5 text-[12px] font-semibold",
                  packs.length <= 1
                    ? "cursor-not-allowed text-ink-faint opacity-50"
                    : "text-ink-faint hover:bg-sunk hover:text-accent-deep"
                )}
                title={packs.length <= 1 ? "Keep at least one bundle" : "Remove"}
              >
                <Trash size={13} weight="bold" />
                Remove
              </button>
            </div>

            <div className="grid gap-3 sm:grid-cols-4">
              <label className="block sm:col-span-2">
                <span className="mb-1 block text-[11.5px] font-semibold text-ink-soft">Name</span>
                <input
                  value={p.label}
                  onChange={(e) => patchPack(i, { label: e.currentTarget.value })}
                  className="w-full rounded-full border border-hair bg-surface px-3.5 py-2 text-sm outline-none focus:border-accent"
                />
              </label>
              <label className="block">
                <span className="mb-1 block text-[11.5px] font-semibold text-ink-soft">
                  Price, USD
                </span>
                <input
                  type="number"
                  min={0.01}
                  step={0.01}
                  value={p.priceUsd}
                  onChange={(e) => patchPack(i, { priceUsd: Number(e.currentTarget.value) })}
                  className="w-full rounded-full border border-hair bg-surface px-3.5 py-2 text-sm outline-none focus:border-accent"
                />
              </label>
              <label className="block">
                <span className="mb-1 block text-[11.5px] font-semibold text-ink-soft">
                  How many
                </span>
                <input
                  type="number"
                  min={1}
                  step={1}
                  value={p.credits}
                  onChange={(e) => patchPack(i, { credits: Number(e.currentTarget.value) })}
                  className="w-full rounded-full border border-hair bg-surface px-3.5 py-2 text-sm outline-none focus:border-accent"
                />
              </label>
            </div>

            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <label className="block">
                <span className="mb-1 block text-[11.5px] font-semibold text-ink-soft">
                  Ribbon, optional
                </span>
                <input
                  value={p.badge}
                  onChange={(e) => patchPack(i, { badge: e.currentTarget.value })}
                  placeholder="Best value"
                  className="w-full rounded-full border border-hair bg-surface px-3.5 py-2 text-sm outline-none focus:border-accent"
                />
              </label>
              <p className="self-end text-[12.5px] text-ink-soft">
                {fmtUsd(p.priceUsd / Math.max(1, p.credits))} a spin
              </p>
            </div>
          </div>
        ))}
      </div>

      <p className="mt-4 rounded-2xl bg-sunk px-4 py-3 text-[12.5px] leading-relaxed text-ink-soft">
        Your cheapest spin is <strong className="text-ink">{fmtUsd(cheapest)}</strong>. That is the
        figure the release matrix compares payouts against, so lowering it tightens every other
        limit. Check the Release matrix page after changing prices.
      </p>

      {err && (
        <p className="mt-3 rounded-2xl border border-accent-line bg-accent-wash px-4 py-2.5 text-[13px] text-accent-deep">
          {err}
        </p>
      )}

      <div className="mt-4 flex items-center justify-end gap-3 border-t border-hair pt-4">
        {state === "saved" && <span className="text-[13px] font-semibold text-good">Saved</span>}
        <Button variant="primary" onClick={save} disabled={!dirty || state === "saving"}>
          {state === "saving" ? "Saving" : "Save credits"}
        </Button>
      </div>
    </Panel>
  );
}
