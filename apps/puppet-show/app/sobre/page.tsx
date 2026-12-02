/**
 * About: `/sobre`. Who made the app and the extension course it comes from.
 *
 * @module
 */

import type { Metadata } from "next";
import { AboutContent } from "@/components/about/AboutContent";

export const metadata: Metadata = {
  title: "Sobre · Vem aí",
  description: "O que é o Vem aí, como funciona e quem o fez: projeto de extensão da UEFS, disciplina EXA622 - Extensão I.",
};

/** The about page. */
export default function AboutPage() {
  return <AboutContent />;
}
