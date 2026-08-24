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
          A player buys credits, opens a machine, and presses Mystery Purchase. One credit is
          spent, an animation plays, and a real card from your Shopify stock is revealed. Every
          spin wins something. The gamble is which card, never whether.
        </P>
        <P>
          Credits are <B>$4.99 for one</B>, <B>$8.99 for two</B>, or <B>$19.98 for five</B>. At
          the five pack that is about <B>$4.00 a spin</B>, and almost every rule below is
          measured against that figure.
        </P>
        <P>
          After the reveal the card is theirs. It goes into their shipping vault and they choose
          between playing again or sending the vault out. Nothing is discarded and nothing is
          resold, so a spin always ends with a card on its way to a customer.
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
          exact copy is reserved in Shopify, before the animation has even finished.
        </P>
        <P>
          This matters because your storefront is still selling the same cards. If a shopper buys
          the card a fraction of a second before the machine claims it, the machine loses the
          race, quietly picks a different card, and the animation simply keeps spinning until it
          has one. The player sees a slightly longer spin and nothing else. They are never shown
          an error, and you never sell the same copy twice.
        </P>
        <P>
          If a player closes the tab mid spin, the reservation expires on its own and the card
          goes back on sale. Nothing stays stuck.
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
          credits are a promise you still owe a card against, so they cannot unlock better
          prizes. Somebody loading a large pack does not move the numbers until they play.
        </P>
        <P>
          Revenue from the last <B>60 minutes</B> forms a pool, and that pool sets the most
          valuable card the machines may hand out right now. Releasing a good card takes money
          back out of the pool, so the ceiling drops again immediately afterwards and has to be
          re-earned.
        </P>
        <Eg>
          Coverage is <B>10x</B>. The shop must have taken in ten times a card&apos;s value
          before that card can go out, which is the same as keeping at least <B>90% margin</B>.
          The margin figure is worked out from coverage rather than set separately, so the two
          can never disagree.
        </Eg>
        <P>
          When the pool is empty the game does not stop. Cheap cards keep flowing exactly as
          normal, and the pool refills with every spin. An empty pool only means the good cards
          are out of reach for the moment.
        </P>
      </>
    ),
  },
  {
    id: "ladder",
    q: "The revenue ladder, and why it stops partway",
    body: (
      <>
        <P>
          Above the cheap band, a table maps how much you have taken recently to the best card
          allowed. It is deliberately cautious on a thin day.
        </P>
        <Eg>
          $500 allows $15 cards. $1,000 allows $20. $2,500 allows $45. $5,000 allows $90.
        </Eg>
        <P>
          The table is a limit, not a promise. Coverage still has to be satisfied on top of it,
          and coverage is usually the tighter of the two early on. From a standing start with no
          revenue at all, the real ceiling is the <B>$2</B> bulk band, whatever the first rung
          of the table says.
        </P>
        <P>
          Once the table would allow more than <B>$50</B>, it stops being consulted and coverage
          decides alone. That is deliberate. Two rules running side by side can disagree with
          each other and leave you guessing which one is in charge, and one rule cannot.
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
          Being able to afford a card is not the same as offering one. Only <B>4%</B> of spins
          even reach above the cheap band. The other 96% return bulk, which is the entire point:
          the game is a way of selling bulk at far more than the cards are individually worth,
          and the occasional good pull is what keeps people opening packs.
        </P>
        <P>
          The player still wins every time, so a bulk spin does not feel like a loss. It feels
          like the one before the good one.
        </P>
        <P>
          This percentage is the single most dangerous setting in the app. Raising it multiplies
          what you give away on every spin, so the settings page refuses to save a value that
          would put you underwater, and tells you the highest number that still works.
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
          <B>10%</B> of every spin on that machine goes into the jar. That slice is carved out
          rather than counted twice, so the same dollar never backs both an ordinary rare and
          the chase. Unlike the hourly pool, the jar never expires. It fills until it holds{" "}
          <B>double</B> the card&apos;s current market value, and only then can the card drop.
        </P>
        <Eg>
          A $200 chase card needs <B>$400</B> in the jar. Releasing it spends that $400, so the
          next chase has to be earned from scratch.
        </Eg>
        <P>
          Double is the default because it means you can replace the card twice over before it
          leaves the building. Raise it if you want a wider margin, at the cost of a longer wait.
        </P>
        <P>
          Because the jar does not decay, a slow week is not wasted. It simply takes longer, and
          the card stays on the board the whole time doing its job of giving people a reason to
          keep playing.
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
          The machine picks one for you and keeps the game running day and night. It chooses
          from your stock, skips anything blacklisted, and puts that card on the board as the
          goal to play towards.
        </P>
        <P>Three things shape the choice:</P>
        <P>
          <B>A ceiling.</B> The featured card is capped at half of recent revenue, so a quiet
          hour cannot put your best card on the board. On a cold start the ceiling assumes a{" "}
          <B>$500</B> goal, so a brand new machine still shows something worth chasing instead of
          an empty banner.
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
          The chosen card stays put until the jar pays for it. It is not swapped every spin and
          it does not disappear during a slow night. Only one copy is set aside, so if you hold
          seven of that card the other six can still be won normally.
        </P>
        <P>
          When it is finally won, the jar empties and a fresh card is chosen straight away, so
          there is always something on the board. Switch this off and the machines simply run
          without a headline prize.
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
          card. It is then held out of ordinary pulls so it cannot fall out by accident, and it
          funds itself from the same jar.
        </P>
        <P>
          There is also a hold back setting, <B>60%</B> by default. Once you are busy the jar
          fills in minutes, and without this a card advertised for a week would be claimed in the
          first half hour, leaving six days of dead banner. The hold back keeps it alive for most
          of the period.
        </P>
        <P>
          Players are never told this number and there is no announced drop time. A published
          window would only move the rush rather than prevent it, and would spike your traffic
          into a single hour.
        </P>
        <P>
          If nobody wins it before the period runs out, the run simply ends and automatic
          selection takes over again. Nothing is stranded, and the jar carries forward.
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
          jar balance, the goal, the ceiling, the pull rates and every threshold stay on the
          server. None of it is sent to the browser, so none of it can be read out of the page.
        </P>
        <P>
          This is worth protecting. If the numbers were visible, somebody could work out exactly
          when a card becomes winnable and play only at that moment, which would hand your best
          stock to whoever reads the fastest.
        </P>
        <P>
          A progress bar is available if you want the drama of watching it fill, but it is{" "}
          <B>off by default</B>. Left off, players simply see a prize worth playing for and no
          clock to game.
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
          live tags, so tagging stock in Shopify removes it from the machines immediately and
          untagging puts it back.
        </P>
        <P>
          Pulling your best cards out changes the game for everyone, because what is left is
          cheaper on average. The panel above the matrix controls recalculates as soon as you
          change the list and tells you what it did to your expected payout, so you can see the
          cost of holding a box back before the convention rather than after.
        </P>
      </>
    ),
  },
  {
    id: "machines",
    q: "Machines, branding and how the reveal looks",
    body: (
      <>
        <P>
          Each machine is its own room with its own page, its own chase card and its own results.
          Add as many as you like. Every one has a display name, a tagline and the game it draws
          from.
        </P>
        <P>
          <B>Branding</B> swaps the artwork players click, so a machine can carry your own
          cabinet image rather than the default. <B>Colour scheme</B> sets the accent and surface
          colours used across popups and buttons.
        </P>
        <P>
          <B>Reveal</B> controls how many cards come out of a single pull, from one up to ten,
          and which animation plays first. With more than one card the player steps through them
          in a carousel, one at a time, with the details changing alongside.
        </P>
        <P>
          <B>TCG pools</B> chooses which games a machine can draw from. Enable several and each
          gets its own machine by default. Turn on Mixed Variety instead and a single machine
          pulls across all of them, either one card from each enabled game or a free mix from the
          combined pool, whichever you pick.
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
          busiest case rather than a quiet one, because a setting that looks fine on a slow
          morning can be ruinous once the pool fills.
        </P>
        <P>
          When something is refused, the message names the setting, explains the consequence in
          plain terms and suggests a value that works. Nothing is silently clamped behind your
          back.
        </P>
        <P>
          When it passes, the panel above the matrix controls shows what you are expected to take
          and pay out per spin, your margin, and anything worth restocking. Green there means the
          configuration you are running is one that makes money.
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
          Every card won is posted out. There is no option to forfeit one, so a spin always ends
          with something owed to a customer.
        </P>
        <P>
          Cards collect in the player&apos;s vault rather than shipping one at a time. They
          travel in groups of <B>20</B> for a flat <B>$6.95</B>, so somebody who keeps playing
          does not keep paying postage. Card 21 starts a second group and a second charge.
        </P>
        <P>
          The player decides when to send a group, which is why the vault is worth watching: it
          rewards them for playing on rather than stopping after one pull. Delivery is 5 to 7
          business days once a group is sent.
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
