"use client";

import { useState } from "react";
import { CaretDown } from "@phosphor-icons/react";
import { Panel, cx } from "@/components/ui";

/**
 * Plain language guide.
 *
 * Written for a shop owner, not an engineer. Every number quoted is a shipped
 * default, so the page and the behaviour cannot drift apart in the reader's
 * head. Collapsible so it can be skimmed rather than read end to end.
 */

interface Topic {
  id: string;
  q: string;
  body: React.ReactNode;
}

const P = ({ children }: { children: React.ReactNode }) => (
  <p className="mb-3 text-[13.5px] leading-relaxed text-ink-soft last:mb-0">{children}</p>
);
const B = ({ children }: { children: React.ReactNode }) => (
  <strong className="font-semibold text-ink">{children}</strong>
);
const Eg = ({ children }: { children: React.ReactNode }) => (
  <p className="mb-3 rounded-2xl bg-sunk px-4 py-3 text-[13px] leading-relaxed text-ink last:mb-0">
    {children}
  </p>
);

const TOPICS: Topic[] = [
  {
    id: "basics",
    q: "What actually happens when someone plays",
    body: (
      <>
        <P>
          A player buys credits, picks a machine, and presses Mystery Purchase. One credit is
          spent, an animation plays, and they get a real card out of your Shopify stock. Every
          spin wins something. The gamble is which card, never whether.
        </P>
        <P>
          Credits are <B>$4.99 for one</B>, <B>$8.99 for two</B>, or <B>$19.98 for five</B>. At
          the five pack that is about <B>$4.00 a spin</B>, which is the figure the whole economy
          is measured against.
        </P>
      </>
    ),
  },
  {
    id: "stock",
    q: "Where the cards come from, and why one can never be sold twice",
    body: (
      <>
        <P>
          Cards come straight from your live Shopify inventory. The moment a spin starts, that
          exact copy is reserved in Shopify before the animation even finishes.
        </P>
        <P>
          This matters because your storefront is still selling the same cards. If a shopper buys
          the card a fraction of a second before the machine claims it, the machine loses the
          race, quietly picks another card, and the animation simply keeps spinning. The player
          never sees a failure and you never sell the same copy twice.
        </P>
        <P>
          If a player closes the tab mid spin, the reservation is released automatically and the
          card goes back on sale.
        </P>
      </>
    ),
  },
  {
    id: "money",
    q: "How the shop decides what it can afford to give away",
    body: (
      <>
        <P>
          Money counts as revenue when a credit is <B>spent</B>, not when it is bought. Unsold
          credits are a promise, not income, so they do not let anyone unlock better prizes.
        </P>
        <P>
          Revenue from the last <B>60 minutes</B> forms a pool. That pool decides the most
          valuable card the machines may hand out right now. Every good card released takes
          money back out of the pool, so the ceiling drops again straight after.
        </P>
        <Eg>
          Coverage is set to <B>10x</B>. That means the shop must have taken in ten times a
          card&apos;s value before it can go out, which is the same as saying you keep at least{" "}
          <B>90% margin</B>. The margin figure is calculated for you, it is not a separate
          setting to get wrong.
        </Eg>
      </>
    ),
  },
  {
    id: "ladder",
    q: "The revenue ladder, and why it stops partway",
    body: (
      <>
        <P>
          Cheap cards are always available. Above that, a table maps how much you have taken to
          the best card allowed. It is deliberately cautious on a thin day.
        </P>
        <Eg>
          $0 gives $5 cards. $500 gives $15. $1,000 gives $20. $5,000 gives $90.
        </Eg>
        <P>
          The table stops being used once the allowed card passes <B>$50</B>. Above that the
          coverage rule takes over on its own. This is on purpose: two separate rules could
          disagree with each other, one rule cannot.
        </P>
      </>
    ),
  },
  {
    id: "rare",
    q: "Why good cards feel rare",
    body: (
      <>
        <P>
          Affording a card is not the same as offering one. Only <B>4%</B> of spins even reach
          above the cheap band. The rest are bulk, which is the point: the game is a way of
          selling through bulk at far more than the cards are individually worth.
        </P>
        <P>
          Turning that percentage up is the fastest way to lose money, so the settings page will
          refuse to save a value that does.
        </P>
      </>
    ),
  },
  {
    id: "chase",
    q: "The chase card and its jar",
    body: (
      <>
        <P>
          The chase card is the headline prize shown at the top of a machine. It has its own
          savings jar, kept completely separate from the hourly pool.
        </P>
        <P>
          <B>10%</B> of every spin on that machine goes into the jar. That slice is carved out,
          not counted twice, so the same dollar never backs both an ordinary rare and the chase.
          The jar does not expire. It fills until it holds <B>double</B> the card&apos;s current
          market value, and only then can the card drop.
        </P>
        <Eg>
          A $200 chase card needs <B>$400</B> in the jar. Releasing it spends that $400, so the
          next one has to be earned from scratch.
        </Eg>
        <P>
          Double is the default because it means you can replace the card twice over before it
          leaves. You can raise it if you want a wider margin.
        </P>
      </>
    ),
  },
  {
    id: "auto",
    q: "What happens when you have not picked a chase card",
    body: (
      <>
        <P>
          The machine picks one for you and keeps the game running day and night. It chooses from
          your stock, skips anything blacklisted, and puts that card on the board as the goal.
        </P>
        <P>Three things shape the choice:</P>
        <P>
          <B>A ceiling.</B> The featured card is capped at half of recent revenue, so a quiet
          hour cannot put your best card on the board. On a cold start the ceiling assumes a{" "}
          <B>$500</B> goal, so a brand new machine still shows something worth chasing rather
          than an empty banner.
        </P>
        <P>
          <B>How many you hold.</B> Cards you have several of are more likely to be featured,
          because those are the ones worth moving.
        </P>
        <P>
          <B>Printed rarity.</B> Common, uncommon, rare, holo and so on each carry a weight you
          can adjust, so price is not the only thing deciding.
        </P>
        <P>
          The chosen card stays put until the jar pays for it. It does not get swapped every
          spin, and it does not disappear during a slow night. Only one copy is set aside, so if
          you hold seven of that card the other six can still be won normally.
        </P>
      </>
    ),
  },
  {
    id: "scheduled",
    q: "Scheduling a chase card yourself",
    body: (
      <>
        <P>
          Turn it on, pick the machine, choose day, week or month, and search your stock for the
          card. It is then held out of ordinary pulls so it cannot fall out by accident.
        </P>
        <P>
          There is also a hold back setting, <B>60%</B> by default. Once you are busy the jar
          fills in minutes, and without this a card advertised for a week would be claimed in the
          first half hour. The hold back keeps it alive for most of the period.
        </P>
        <P>
          Players are never told this number, and there is no announced drop time. A published
          window would just move a rush rather than prevent one.
        </P>
      </>
    ),
  },
  {
    id: "hidden",
    q: "What players can see, and what they cannot",
    body: (
      <>
        <P>
          Players see the chase card, its name, picture and market value, and that is all. The
          jar balance, the goal, the ceiling, the odds and every threshold stay on the server.
          None of it is sent to the browser, so none of it can be read out of the page.
        </P>
        <P>
          A progress bar is available if you want it, but it is <B>off by default</B>. Leave it
          off and players simply see a prize worth playing for.
        </P>
      </>
    ),
  },
  {
    id: "blacklist",
    q: "Holding stock back",
    body: (
      <>
        <P>
          Cards going to a convention or the counter can be excluded. They stay listed and
          sellable on Shopify, they just cannot be won.
        </P>
        <P>
          Exclude individual cards by searching for them, or use a rule to hold back a whole
          batch: a Shopify tag, everything above a price, or a SKU prefix. Tag rules read your
          live tags, so tagging stock in Shopify removes it from the machines immediately.
        </P>
      </>
    ),
  },
  {
    id: "safety",
    q: "The settings will not let you lose money",
    body: (
      <>
        <P>
          Every dial is adjustable, but any combination that pays out more than it takes in is
          refused rather than saved. The check runs against your real stock, and it tests the
          busiest case rather than a quiet one, because a setting that is fine on a slow morning
          can be ruinous once the pool fills.
        </P>
        <P>
          When something is refused, the message names the setting, explains the consequence and
          suggests a value that works. The panel above the matrix controls also shows what you
          are expected to earn and pay out per spin, and what to restock.
        </P>
      </>
    ),
  },
  {
    id: "shipping",
    q: "Getting cards to the player",
    body: (
      <>
        <P>
          Every card won is posted out. Cards travel in groups of <B>20</B> for a flat{" "}
          <B>$6.95</B>, so a player who keeps playing does not keep paying postage. Card 21
          starts a second group and a second charge. Delivery is 5 to 7 business days.
        </P>
      </>
    ),
  },
];

export default function GuidePanel() {
  const [open, setOpen] = useState<string | null>(TOPICS[0].id);

  return (
    <Panel>
      <h3 className="mb-1 text-lg font-bold tracking-tight">How it all works</h3>
      <p className="mb-5 max-w-[62ch] text-[13px] leading-relaxed text-ink-soft">
        Plain English, no jargon. Every figure here is the current default, so what you read
        matches what the machines actually do.
      </p>

      <div className="divide-y divide-hair overflow-hidden rounded-card border border-hair">
        {TOPICS.map((t) => {
          const on = open === t.id;
          return (
            <div key={t.id}>
              <button
                type="button"
                aria-expanded={on}
                onClick={() => setOpen(on ? null : t.id)}
                className="flex w-full items-center gap-3 px-4 py-3.5 text-left transition-colors hover:bg-surface-2"
              >
                <span className="min-w-0 flex-1 text-[14px] font-semibold">{t.q}</span>
                <CaretDown
                  size={15}
                  weight="bold"
                  className={cx(
                    "shrink-0 text-ink-faint transition-transform duration-300",
                    on && "rotate-180"
                  )}
                />
              </button>
              {on && <div className="border-t border-hair bg-surface-2 px-4 py-4">{t.body}</div>}
            </div>
          );
        })}
      </div>

      <p className="mt-4 text-[12.5px] leading-relaxed text-ink-faint">
        Change a default and this page keeps describing the shipped value, so check the relevant
        section for what you are actually running.
      </p>
    </Panel>
  );
}
