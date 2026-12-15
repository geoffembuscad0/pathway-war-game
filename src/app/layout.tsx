import type { Metadata, Viewport } from "next";
import { Barlow, Saira_Condensed } from "next/font/google";
import "./globals.css";

const body = Barlow({
  variable: "--font-barlow",
  weight: ["400", "600"],
  subsets: ["latin"],
});

const display = Saira_Condensed({
  variable: "--font-saira",
  weight: ["600", "800"],
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Pathway War Game",
  description: "A single-player, turn-based squad tactics game. Outmaneuver a CPU-controlled enemy.",
};

export const viewport: Viewport = {
  themeColor: "#1c2620",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${body.variable} ${display.variable} antialiased`}>
      <body>{children}</body>
    </html>
  );
}