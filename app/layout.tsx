import type { Metadata } from "next";
import { Bricolage_Grotesque, Instrument_Serif, DM_Mono } from "next/font/google";
import "./globals.css";

const bricolage = Bricolage_Grotesque({ subsets: ["latin"], weight: ["400", "500", "600", "700"], variable: "--font-bricolage" });
const instrument = Instrument_Serif({ subsets: ["latin"], weight: "400", style: ["normal", "italic"], variable: "--font-instrument" });
const dmMono = DM_Mono({ subsets: ["latin"], weight: ["400", "500"], variable: "--font-dm-mono" });

export const metadata: Metadata = {
  title: "TripSplit: an agent that books the room and splits the cost",
  description: "TripSplit books one room for a group by card through Agent Vault and collects each traveller's share in stablecoins on Celo, under a limit each person sets and can revoke.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${bricolage.variable} ${instrument.variable} ${dmMono.variable}`}>
      <body>{children}</body>
    </html>
  );
}
