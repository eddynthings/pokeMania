"use client";

import { useCallback, useEffect, useState } from "react";
import { ArrowLeft, WarningCircle } from "@phosphor-icons/react";
import { Button, Panel } from "@/components/ui";
import type {
  AppSettings,
  ColourScheme,
  MachineSetting,
  PoolSettings,
  RevealSettings,
  SettingsPatch,
} from "@/lib/settings";
import AdminNav, { SECTIONS, type SectionId } from "./AdminNav";
import BrandingPanel from "./BrandingPanel";
import ColoursPanel from "./ColoursPanel";
import MachinesPanel from "./MachinesPanel";
import MatrixPanel from "./MatrixPanel";
import BlacklistPanel from "./BlacklistPanel";
import ChasePanel from "./ChasePanel";
import CreditsPanel from "./CreditsPanel";
import GuidePanel from "./GuidePanel";
import Recommendations from "./Recommendations";
import PoolsPanel from "./PoolsPanel";
import RevealPanel from "./RevealPanel";

/**
 * Merchant admin.
 *
 * Every section saves on its own, against the section of the settings file it
 * owns, so a half finished edit in one panel never rides along with another.
 * The release matrix is the exception: it saves to /api/matrix.
 *
 * Only one section is rendered at a time. All shared state lives here in the
 * parent, so switching sections never discards a pending edit and the advice
 * panel keeps its refresh key across navigation.
 */

/** Name, tagline, pool and id. What the Machines panel is responsible for. */
const coreOf = (ms: MachineSetting[]) =>
  JSON.stringify(ms.map((m) => [m.id, m.name, m.tagline, m.pool]));

/** Artwork only. What the Branding panel is responsible for. */
const brandOf = (ms: MachineSetting[]) => JSON.stringify(ms.map((m) => [m.id, m.imageUrl]));

function PanelSkeleton({ rows }: { rows: number }) {
  return (
    <Panel>
      <div className="mb-5 flex items-center gap-3 border-b border-hair pb-4">
        <div className="skel size-9 shrink-0 rounded-full" />
        <div className="min-w-0 flex-1">
          <div className="skel h-4 w-40 rounded-full" />
          <div className="skel mt-2 h-3 w-2/3 rounded-full" />
        </div>
      </div>
      <div className="grid gap-2.5">
        {Array.from({ length: rows }, (_, i) => (
          <div key={i} className="skel h-11 rounded-2xl" />
        ))}
      </div>
    </Panel>
  );
}

export default function AdminSettings() {
  const [draft, setDraft] = useState<AppSettings | null>(null);
  const [saved, setSaved] = useState<AppSettings | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  // Bumped after a matrix or blacklist change so the advice re-checks.
  const [recoKey, setRecoKey] = useState(0);
  const [active, setActive] = useState<SectionId>("machines");

  // Deep link so a refresh or a shared URL lands on the same section.
  useEffect(() => {
    const fromHash = window.location.hash.replace("#", "") as SectionId;
    if (SECTIONS.some((s) => s.id === fromHash)) setActive(fromHash);
  }, []);

  const go = useCallback((id: SectionId) => {
    setActive(id);
    window.history.replaceState(null, "", `#${id}`);
  }, []);

  const load = useCallback(async () => {
    setLoadError(null);
    try {
      const res = await fetch("/api/settings", { cache: "no-store" });
      if (!res.ok) throw new Error(`Settings request failed with ${res.status}`);
      const body = (await res.json()) as { settings: AppSettings };
      setDraft(body.settings);
      setSaved(body.settings);
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : String(e));
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  /**
   * Sends one section. The response carries the whole normalised file, so the
   * saved baseline is refreshed while other panels keep their pending edits.
   */
  const saveSection = useCallback(
    async (patch: SettingsPatch, keys: (keyof AppSettings)[]) => {
      const res = await fetch("/api/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });
      const body = (await res.json()) as { settings?: AppSettings; error?: string };
      if (!res.ok || !body.settings) {
        throw new Error(body.error ?? `Save failed with ${res.status}`);
      }
      const next = body.settings;
      setSaved(next);
      // Adopt the server's version of the sections just sent, so any clamping
      // it applied shows up immediately instead of looking like a stuck edit.
      setDraft((d) => {
        if (!d) return next;
        const merged: AppSettings = { ...d };
        for (const k of keys) {
          if (k === "machines") merged.machines = next.machines;
          if (k === "colours") merged.colours = next.colours;
          if (k === "reveal") merged.reveal = next.reveal;
          if (k === "pools") merged.pools = next.pools;
          if (k === "currency") merged.currency = next.currency;
          if (k === "packs") merged.packs = next.packs;
        }
        return merged;
      });
    },
    []
  );

  if (loadError) {
    return (
      <Panel>
        <div className="flex flex-col items-start gap-3">
          <span className="flex items-center gap-2 text-[15px] font-bold text-accent-deep">
            <WarningCircle size={19} weight="duotone" />
            Could not load your settings
          </span>
          <p className="text-[13.5px] text-ink-soft">{loadError}</p>
          <Button type="button" variant="primary" onClick={() => void load()}>
            Try again
          </Button>
        </div>
      </Panel>
    );
  }

  if (!draft || !saved) {
    return (
      <div className="grid gap-6 lg:grid-cols-[214px_minmax(0,1fr)]">
        <div className="hidden gap-1 lg:grid">
          {Array.from({ length: 7 }, (_, i) => (
            <div key={i} className="skel h-12 rounded-card" />
          ))}
        </div>
        <PanelSkeleton rows={3} />
      </div>
    );
  }

  const setMachines = (machines: MachineSetting[]) => setDraft({ ...draft, machines });
  const setColours = (colours: ColourScheme) => setDraft({ ...draft, colours });
  const setReveal = (reveal: RevealSettings) => setDraft({ ...draft, reveal });
  const setPools = (pools: PoolSettings) => setDraft({ ...draft, pools });

  const saveMachines = () => saveSection({ machines: draft.machines }, ["machines"]);

  const dirty: Partial<Record<SectionId, boolean>> = {
    machines: coreOf(draft.machines) !== coreOf(saved.machines),
    branding: brandOf(draft.machines) !== brandOf(saved.machines),
    colours: JSON.stringify(draft.colours) !== JSON.stringify(saved.colours),
    reveal: JSON.stringify(draft.reveal) !== JSON.stringify(saved.reveal),
    pools: JSON.stringify(draft.pools) !== JSON.stringify(saved.pools),
    credits:
      JSON.stringify([draft.currency, draft.packs]) !==
      JSON.stringify([saved.currency, saved.packs]),
  };

  const bumpReco = () => setRecoKey((n) => n + 1);

  const panel = () => {
    switch (active) {
      case "guide":
        return <GuidePanel />;
      case "credits":
        return (
          <CreditsPanel
            currency={draft.currency}
            packs={draft.packs}
            onChange={({ currency, packs }) => setDraft({ ...draft, currency, packs })}
            onSave={() =>
              saveSection({ currency: draft.currency, packs: draft.packs }, [
                "currency",
                "packs",
              ])
            }
            dirty={Boolean(dirty.credits)}
          />
        );
      case "machines":
        return (
          <MachinesPanel
            machines={draft.machines}
            onChange={setMachines}
            onSave={saveMachines}
            dirty={Boolean(dirty.machines)}
          />
        );
      case "branding":
        return (
          <BrandingPanel
            machines={draft.machines}
            onChange={setMachines}
            onSave={saveMachines}
            dirty={Boolean(dirty.branding)}
          />
        );
      case "colours":
        return (
          <ColoursPanel
            colours={draft.colours}
            onChange={setColours}
            onSave={() => saveSection({ colours: draft.colours }, ["colours"])}
            dirty={Boolean(dirty.colours)}
          />
        );
      case "reveal":
        return (
          <RevealPanel
            reveal={draft.reveal}
            onChange={setReveal}
            onSave={() => saveSection({ reveal: draft.reveal }, ["reveal"])}
            dirty={Boolean(dirty.reveal)}
          />
        );
      case "pools":
        return (
          <PoolsPanel
            pools={draft.pools}
            onChange={setPools}
            onSave={() => saveSection({ pools: draft.pools }, ["pools"])}
            dirty={Boolean(dirty.pools)}
          />
        );
      case "chase":
        return <ChasePanel />;
      case "blacklist":
        // The advice rides along: holding stock back changes the economics, and
        // seeing that land on the same screen is the point of the panel.
        return (
          <>
            <BlacklistPanel onChanged={bumpReco} />
            <Recommendations refreshKey={recoKey} />
          </>
        );
      case "matrix":
        return (
          <>
            <Recommendations refreshKey={recoKey} />
            <MatrixPanel onSaved={bumpReco} />
          </>
        );
    }
  };

  const current = SECTIONS.find((s) => s.id === active);

  return (
    <div className="grid gap-6 lg:grid-cols-[214px_minmax(0,1fr)]">
      <AdminNav active={active} onSelect={go} dirty={dirty} />

      <div className="min-w-0">
        {current && (
          <div className="mb-4 hidden lg:block">
            <h2 className="text-[22px] font-extrabold tracking-tight">{current.label}</h2>
            <p className="mt-0.5 text-[13px] text-ink-soft">{current.blurb}</p>
          </div>
        )}

        {panel()}

        <p className="px-2 pb-6 pt-1 text-[12.5px] text-ink-faint">
          Settings other than the release matrix are stored in a JSON file on the server. The
          multi-tenant migration will move them into a per-store record.
        </p>
      </div>
    </div>
  );
}

export function AdminHeader() {
  return (
    <header className="sticky top-0 z-40 flex items-center gap-3 border-b border-hair bg-white/85 px-3.5 py-3 backdrop-blur-xl backdrop-saturate-150 sm:px-7">
      <a
        href="/"
        className="inline-flex items-center gap-2 rounded-full border border-hair bg-surface px-3.5 py-2 text-[13px] font-semibold text-ink-soft shadow-lift1 transition-[transform,box-shadow] duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] hover:-translate-y-px hover:shadow-lift2"
      >
        <ArrowLeft size={15} weight="bold" />
        Arcade
      </a>
      <span className="min-w-0">
        <span className="block text-base font-extrabold leading-none tracking-tight">
          Merchant settings
        </span>
        <span className="mt-0.5 block text-[10px] font-semibold uppercase tracking-[0.16em] text-ink-faint">
          Mystery Arcade
        </span>
      </span>
    </header>
  );
}
