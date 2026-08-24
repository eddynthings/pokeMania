"use client";

import { useState } from "react";
import { Package, ArrowLeft, CheckCircle, Tray, ClockCounterClockwise } from "@phosphor-icons/react";
import { useGame } from "@/lib/store";
import { TIER_COLOR } from "@/lib/tiers";
import { PokeBall } from "./Icons";
import { CurrencyIcon } from "./CurrencyContext";
import { Button, EmptyState, Panel, SummaryRow, cx } from "./ui";
import {
  CARDS_PER_GROUP,
  SHIPPING_PER_GROUP,
  fmtDate,
  fmtUsd,
  groupsFor,
  shippingCost,
  slotsLeftInGroup,
} from "@/lib/shipping";

type Tab = "shipping" | "activity";

function Tab_({ on, children, ...rest }: React.ComponentProps<"button"> & { on?: boolean }) {
  return (
    <button
      className={cx(
        "rounded-full border px-4 py-2.5 text-[13.5px] font-semibold shadow-lift1",
        "transition-[transform,border-color,background-color] duration-300 ease-[cubic-bezier(0.16,1,0.3,1)]",
        "hover:-translate-y-px",
        on ? "border-transparent bg-ink text-white" : "border-hair bg-surface text-ink-soft hover:border-hair-strong"
      )}
      {...rest}
    >
      {children}
    </button>
  );
}

export default function AccountView({ onBack }: { onBack: () => void }) {
  const { state, dispatch } = useGame();
  const [tab, setTab] = useState<Tab>("shipping");

  const n = state.vault.length;
  const groups = groupsFor(n);
  const cost = shippingCost(n);
  const slots = slotsLeftInGroup(n);
  const filled = n === 0 ? 0 : n % CARDS_PER_GROUP === 0 ? CARDS_PER_GROUP : n % CARDS_PER_GROUP;

  return (
    <div className="mx-auto w-full max-w-[1080px] flex-1 px-4 pb-18 pt-6 sm:px-8 sm:pt-10">
      <h2 className="mb-1.5 text-[clamp(26px,3vw,34px)] font-extrabold tracking-tighter">
        Your account
      </h2>
      <p className="mb-6.5 max-w-[62ch] text-[14.5px] leading-relaxed text-ink-soft">
        Every card you win ships to you. Cards travel in groups of {CARDS_PER_GROUP} for a flat{" "}
        {fmtUsd(SHIPPING_PER_GROUP)} per group, so playing more does not cost more to post.
      </p>

      <div className="mb-6 flex flex-wrap gap-1.5">
        <Tab_ on={tab === "shipping"} onClick={() => setTab("shipping")}>Shipping</Tab_>
        <Tab_ on={tab === "activity"} onClick={() => setTab("activity")}>Activity</Tab_>
        <Tab_ onClick={onBack}>
          <ArrowLeft size={14} weight="bold" className="mr-1 inline align-[-2px]" />
          Arcade
        </Tab_>
      </div>

      {tab === "shipping" && (
        <>
          <Panel>
            <h3 className="mb-1 text-lg font-bold tracking-tight">Shipping vault</h3>
            <p className="mb-4.5 max-w-[62ch] text-[13px] leading-relaxed text-ink-soft">
              Cards you have won that have not posted yet. Keep playing to fill this group, or ship
              now and pay for the groups you have.
            </p>

            {n === 0 ? (
              <EmptyState
                art={<Tray size={44} weight="duotone" />}
                title="Nothing waiting to ship"
                body="Win a card and it lands here, ready to post out to you."
              />
            ) : (
              <>
                <div className="my-4 h-2.5 overflow-hidden rounded-full bg-sunk">
                  <div
                    className="h-full rounded-full bg-accent transition-[width] duration-600 ease-[cubic-bezier(0.16,1,0.3,1)]"
                    style={{ width: `${(filled / CARDS_PER_GROUP) * 100}%` }}
                  />
                </div>
                <div className="flex justify-between text-[12.5px] font-medium text-ink-faint">
                  <span>{filled} of {CARDS_PER_GROUP} in this group</span>
                  <span>{slots > 0 ? `${slots} slot${slots === 1 ? "" : "s"} left` : "Group full"}</span>
                </div>

                <div className="mt-4.5">
                  <SummaryRow label="Cards waiting" value={n} />
                  <SummaryRow
                    label={`Groups (${groups} × ${fmtUsd(SHIPPING_PER_GROUP)})`}
                    value={groups}
                  />
                  <SummaryRow label="Shipping due" value={fmtUsd(cost)} total />
                </div>

                <div className="mt-5 grid grid-cols-[repeat(auto-fill,minmax(88px,1fr))] gap-2.5">
                  {state.vault.slice(0, 24).map((c, i) => (
                    <div
                      key={c.uid}
                      style={{ animationDelay: `${i * 26}ms` }}
                      className="relative overflow-hidden rounded-[10px] bg-sunk shadow-lift1 animate-popin transition-[transform,box-shadow] duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] hover:-translate-y-0.5 hover:scale-[1.03] hover:shadow-lift2"
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={c.image} alt={c.name} className="block w-full" />
                      <span
                        className="absolute bottom-1.5 left-1.5 rounded-full px-1.5 py-0.5 text-[8.5px] font-extrabold uppercase tracking-wide text-white"
                        style={{ background: TIER_COLOR[c.tier] }}
                      >
                        {c.tier}
                      </span>
                    </div>
                  ))}
                </div>

                <Button
                  variant="primary"
                  size="lg"
                  full
                  className="mt-5"
                  onClick={() => dispatch({ type: "SHIP_VAULT" })}
                >
                  <Package size={18} weight="duotone" />
                  Ship {n} card{n === 1 ? "" : "s"} · {fmtUsd(cost)}
                </Button>
              </>
            )}
          </Panel>

          <Panel style={{ animationDelay: "70ms" }}>
            <h3 className="mb-1 text-lg font-bold tracking-tight">Shipments</h3>
            <p className="mb-4.5 text-[13px] leading-relaxed text-ink-soft">
              Arrives 5 to 7 business days after processing.
            </p>
            {state.shipments.length === 0 ? (
              <EmptyState
                art={<PokeBall size={42} />}
                title="No shipments yet"
                body="Once you send a group off, you can track it from here."
              />
            ) : (
              state.shipments.map((s) => (
                <div key={s.id} className="border-t border-hair py-4.5 first:border-t-0 first:pt-1">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <span className="text-[15px] font-extrabold tracking-tight">{s.id}</span>
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-good-wash px-2.5 py-1 text-[10.5px] font-extrabold uppercase tracking-[0.08em] text-good">
                      <CheckCircle size={13} weight="fill" />
                      {s.status.replace("_", " ")}
                    </span>
                  </div>
                  <div className="mt-2.5 flex flex-wrap gap-5 text-[13px] text-ink-soft">
                    <span><b className="font-bold tabular-nums text-ink">{s.cards.length}</b> cards</span>
                    <span><b className="font-bold tabular-nums text-ink">{s.groups}</b> group{s.groups > 1 ? "s" : ""}</span>
                    <span>Postage <b className="font-bold tabular-nums text-ink">{fmtUsd(s.cost)}</b></span>
                    <span>
                      Arrives <b className="font-bold text-ink">{fmtDate(s.etaStart)}</b> to{" "}
                      <b className="font-bold text-ink">{fmtDate(s.etaEnd)}</b>
                    </span>
                  </div>
                  <div className="mt-3 flex flex-wrap items-center gap-1.5">
                    {s.cards.slice(0, 14).map((c) => (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img key={c.uid} src={c.image} alt={c.name} className="w-9 rounded-[5px] shadow-lift1" />
                    ))}
                    {s.cards.length > 14 && (
                      <span className="pl-1.5 text-xs font-semibold text-ink-faint">
                        +{s.cards.length - 14} more
                      </span>
                    )}
                  </div>
                </div>
              ))
            )}
          </Panel>
        </>
      )}

      {tab === "activity" && (
        <Panel>
          <h3 className="mb-1 text-lg font-bold tracking-tight">Activity</h3>
          <p className="mb-4.5 text-[13px] leading-relaxed text-ink-soft">
            Credit purchases, spins and postage charges.
          </p>
          {state.ledger.length === 0 ? (
            <EmptyState
              art={<ClockCounterClockwise size={42} weight="duotone" />}
              title="No activity yet"
              body="Buy credits and take a spin. Everything you do shows up here."
            />
          ) : (
            <div>
              {state.ledger.slice(0, 60).map((l) => (
                <div
                  key={l.id}
                  className="flex justify-between gap-3.5 border-b border-hair py-3.5 last:border-b-0"
                >
                  <div>
                    <div className="text-sm font-semibold">{l.note}</div>
                    <div className="mt-0.5 text-xs text-ink-faint">
                      {new Date(l.at).toLocaleString()}
                    </div>
                  </div>
                  <div className="whitespace-nowrap text-right tabular-nums">
                    {l.amountUsd != null && (
                      <div className="text-sm font-bold">{fmtUsd(l.amountUsd)}</div>
                    )}
                    {l.credits != null && (
                      <div
                        className={cx(
                          "inline-flex items-center gap-1 text-[13px] font-bold",
                          l.credits > 0 ? "text-good" : "text-accent-deep"
                        )}
                      >
                        <CurrencyIcon size={12} />
                        {l.credits > 0 ? "+" : ""}
                        {l.credits}
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </Panel>
      )}
    </div>
  );
}
