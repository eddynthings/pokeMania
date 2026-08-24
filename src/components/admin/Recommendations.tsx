"use client";

import { useCallback, useEffect, useState } from "react";
import {
  WarningOctagon,
  Warning,
  CheckCircle,
  Info,
  ArrowClockwise,
} from "@phosphor-icons/react";
import { cx } from "@/components/ui";

type Severity = "critical" | "warning" | "info" | "ok";

interface Recommendation {
  id: string;
  severity: Severity;
  title: string;
  detail: string;
  action: string;
  field?: string;
}

interface Economics {
  revenuePerSpinUsd: number;
  expectedPayoutPerSpinUsd: number;
  expectedMarginPct: number;
  bulkShareOfSpins: number;
  averageBulkCardUsd: number;
  averagePremiumCardUsd: number;
}

interface Payload {
  recommendations: Recommendation[];
  economics: Economics;
  headline: { severity: Severity; message: string };
}

const TONE: Record<Severity, { wrap: string; icon: string; Icon: typeof Warning }> = {
  critical: {
    wrap: "border-accent-line bg-accent-wash",
    icon: "text-accent-deep",
    Icon: WarningOctagon,
  },
  warning: {
    wrap: "border-[#e6cfa3] bg-[#fdf7ec]",
    icon: "text-[#a9741f]",
    Icon: Warning,
  },
  info: { wrap: "border-hair bg-sunk", icon: "text-ink-faint", Icon: Info },
  ok: { wrap: "border-[#bfe0cb] bg-good-wash", icon: "text-good", Icon: CheckCircle },
};

const usd = (n: number) => `$${n.toFixed(2)}`;

/**
 * Sits directly above the matrix controls. The merchant can move any dial and
 * immediately see whether the result is still profitable and whether their
 * stock can actually support it.
 */
export default function Recommendations({ refreshKey = 0 }: { refreshKey?: number }) {
  const [data, setData] = useState<Payload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/matrix/recommendations", { cache: "no-store" });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? `HTTP ${res.status}`);
      setData(json as Payload);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load, refreshKey]);

  if (loading && !data) {
    return <div className="skel mb-4 h-28 w-full rounded-panel" />;
  }

  if (error) {
    return (
      <div className="mb-4 rounded-panel border border-accent-line bg-accent-wash p-5 text-[13.5px] text-accent-deep">
        Could not load recommendations: {error}
      </div>
    );
  }
  if (!data) return null;

  const tone = TONE[data.headline.severity];
  const HeadIcon = tone.Icon;
  const econ = data.economics;
  const lossMaking = econ.expectedMarginPct <= 0;

  return (
    <section className="mb-4">
      <div className={cx("rounded-panel border p-5 shadow-lift1", tone.wrap)}>
        <div className="flex items-start gap-3">
          <HeadIcon size={22} weight="fill" className={cx("mt-0.5 shrink-0", tone.icon)} />
          <div className="min-w-0 flex-1">
            <p className={cx("text-[15px] font-bold", tone.icon)}>{data.headline.message}</p>

            {/* The economic model, stated plainly. This is the number that matters. */}
            <dl className="mt-3 grid grid-cols-2 gap-x-5 gap-y-2 sm:grid-cols-4">
              {[
                ["Revenue a spin", usd(econ.revenuePerSpinUsd)],
                ["Expected payout", usd(econ.expectedPayoutPerSpinUsd)],
                [
                  "Expected margin",
                  `${econ.expectedMarginPct}%`,
                  lossMaking ? "text-accent-deep" : "text-ink",
                ],
                ["Spins landing bulk", `${econ.bulkShareOfSpins}%`],
              ].map(([k, v, cls]) => (
                <div key={k}>
                  <dt className="text-[10px] font-bold uppercase tracking-[0.09em] text-ink-faint">
                    {k}
                  </dt>
                  <dd
                    className={cx(
                      "mt-0.5 text-[15px] font-extrabold tabular-nums",
                      (cls as string) ?? "text-ink"
                    )}
                  >
                    {v}
                  </dd>
                </div>
              ))}
            </dl>
          </div>
          <button
            onClick={() => void load()}
            title="Re-check against current stock"
            className="shrink-0 rounded-full border border-hair bg-surface p-2 text-ink-soft shadow-lift1 transition-transform duration-300 hover:-translate-y-px active:scale-95"
          >
            <ArrowClockwise size={15} weight="bold" className={loading ? "animate-spin" : ""} />
          </button>
        </div>

        {data.recommendations.length > 0 && (
          <ul className="mt-4 space-y-2.5 border-t border-hair/60 pt-4">
            {data.recommendations.map((r) => {
              const t = TONE[r.severity];
              const RIcon = t.Icon;
              return (
                <li key={r.id} className="flex items-start gap-2.5">
                  <RIcon size={16} weight="fill" className={cx("mt-0.5 shrink-0", t.icon)} />
                  <div className="min-w-0">
                    <p className="text-[13.5px] font-bold text-ink">{r.title}</p>
                    <p className="mt-0.5 text-[13px] leading-relaxed text-ink-soft">{r.detail}</p>
                    <p className="mt-1 text-[13px] font-semibold leading-relaxed text-ink">
                      Fix: {r.action}
                    </p>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </section>
  );
}
