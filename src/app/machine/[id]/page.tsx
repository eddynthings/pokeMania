import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { MACHINES } from "@/lib/machines";
import MachineRoom from "@/components/MachineRoom";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const m = MACHINES.find((x) => x.id === id);
  return {
    title: m ? `${m.name} · Mystery Arcade` : "Machine · Mystery Arcade",
    description: m?.tagline,
  };
}

/**
 * One machine, one room. Each cabinet gets its own page so it can carry its own
 * branding, chase card, animation and results rather than sharing one screen.
 */
export default async function MachinePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const machine = MACHINES.find((m) => m.id === id);
  if (!machine) notFound();
  return <MachineRoom machineId={machine.id} />;
}
