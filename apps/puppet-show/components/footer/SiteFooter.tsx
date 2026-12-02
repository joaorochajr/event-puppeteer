/**
 * The site's footer: the app name, where it comes from and a link to the
 * "Sobre" page. Hidden on the kiosk display and in the dashboard, which take
 * the whole screen with their own frame.
 *
 * @module
 */

"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { IsFrameless } from "@/lib/frames";

/** The footer as drawn, independent of the route. */
export function Footer() {
  return (
    <footer className="mt-auto border-t border-[color:var(--line)]">
      <div className="mx-auto flex w-full max-w-page flex-wrap items-center justify-between gap-3 px-4 py-6 text-sm sm:px-6">
        <p className="t3 m-0">Vem aí · projeto de extensão da UEFS</p>
        <Link href="/sobre" className="focus-ring t2 rounded-md font-medium underline-offset-4 hover:underline">
          Sobre o projeto
        </Link>
      </div>
    </footer>
  );
}

/** The footer, on every page that has one. */
export function SiteFooter() {
  const pathname = usePathname();
  if (IsFrameless(pathname)) return null;
  return <Footer />;
}
