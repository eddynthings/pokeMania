"use client";

import { useCallback } from "react";
import { useRouter } from "next/navigation";
import TopBar from "@/components/TopBar";
import MachineSprite from "@/components/MachineSprite";
import { MACHINES, type Machine } from "@/lib/machines";

/**
 * Arcade floor. Picking a cabinet opens that machine's own page rather than
 * starting a spin, so each one can carry its own chase card, branding,
 * animation and results.
 */
export default function Page() {
  const router = useRouter();

  const open = useCallback(
    (m: Machine) => router.push(`/machine/${m.id}`),
    [router]
  );

  return (
    <div className="flex min-h-[100dvh] flex-col bg-canvas">
      <TopBar
        view="arcade"
        onNavigate={(v) => router.push(v === "account" ? "/machine/flex" : "/")}
        onBuyCredits={() => router.push("/machine/flex")}
      />

      <main className="alley-scrim relative flex flex-1 items-end justify-center overflow-hidden bg-[url('/back_streets.jpg')] bg-cover bg-[center_58%] min-h-[calc(100dvh-63px)]">
        <div className="relative z-2 flex items-end justify-center gap-3 px-4 pb-8 sm:gap-8 sm:px-10 sm:pb-14">
          {MACHINES.map((m, i) => (
            <MachineSprite key={m.id} machine={m} depth={i} onSelect={open} />
          ))}
        </div>
      </main>
    </div>
  );
}
