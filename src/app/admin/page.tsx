import type { Metadata } from "next";
import AdminSettings, { AdminHeader } from "@/components/admin/AdminSettings";

export const metadata: Metadata = {
  title: "Merchant settings · Mystery Arcade",
  description: "Machines, branding, colours, reveals, pools and the release matrix.",
};

export const dynamic = "force-dynamic";

export default function AdminPage() {
  return (
    <main className="min-h-dvh bg-canvas">
      <AdminHeader />
      <div className="mx-auto w-full max-w-[1180px] px-3.5 pb-10 pt-5 sm:px-7">
        <AdminSettings />
      </div>
    </main>
  );
}
