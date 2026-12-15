import type { Metadata } from "next";
import HowToPlayClient from "@/components/HowToPlayClient";
import { buildSlides } from "@/content/rules";

export const metadata: Metadata = {
  title: "How to play | Pathway War Game",
  description: "The rules, units, terrain and controls of Pathway War Game, one slide at a time.",
};

// Server Component: the rules text is built here from the engine's numbers.
// Only the slideshow itself (and the Pixi backdrop inside it) runs in the browser.
export default function HowToPlayPage() {
  return <HowToPlayClient slides={buildSlides()} />;
}