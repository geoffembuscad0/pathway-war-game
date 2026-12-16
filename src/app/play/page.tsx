import type { Metadata } from "next";
import PlayClient from "@/components/PlayClient";

export const metadata: Metadata = {
  title: "Play | Pathway War Game",
  description: "Command your squad against the CPU in a turn-based skirmish.",
};

// Server Component wrapper. PlayClient shows the loading screen, preloads the
// game in the browser, then mounts the Pixi canvas. Pixi never runs on the server.
export default function PlayPage() {
  return <PlayClient />;
}