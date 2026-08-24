import type { Metadata } from "next";
import { Outfit } from "next/font/google";
import "./globals.css";
import { GameProvider } from "@/lib/store";
import { CurrencyProvider } from "@/components/CurrencyContext";

/** Outfit: geometric, rounded, friendly. Reads Pokemon Center, not corporate SaaS. */
const outfit = Outfit({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800"],
  variable: "--font-outfit",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Mystery Arcade · Back Streets",
  description:
    "Pick a machine, spend a credit, rip a mystery pack. Every spin is a guaranteed card.",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className={outfit.variable}>
      <body>
        <CurrencyProvider>
          <GameProvider>{children}</GameProvider>
        </CurrencyProvider>
      </body>
    </html>
  );
}
