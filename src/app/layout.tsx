import type { Metadata, Viewport } from "next";
import { Bricolage_Grotesque, Figtree } from "next/font/google";
import { APP_NAME } from "@/lib/format";
import "./globals.css";

export const metadata: Metadata = {
  title: APP_NAME,
  description: "Booking, reminders, and rebooking for independent dog trainers and groomers.",
};

// Self-hosted by Next at build time (no runtime request to Google, no new dependency).
const figtree = Figtree({ subsets: ["latin"], variable: "--font-figtree", display: "swap" });
const bricolage = Bricolage_Grotesque({ subsets: ["latin"], variable: "--font-bricolage", display: "swap" });

export const viewport: Viewport = { width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${figtree.variable} ${bricolage.variable}`}>
      <body>{children}</body>
    </html>
  );
}
