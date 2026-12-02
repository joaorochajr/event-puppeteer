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

/** Paths shown without the footer. */
const FOOTERLESS_PATHS = ["/display"];

/** Sections with their own frame, shown without the footer. */
const FOOTERLESS_PREFIXES = ["/dashboard"];

/** Whether `pathname` is shown without the footer. */
export function IsFooterless(pathname: string): boolean {
  return FOOTERLESS_PATHS.includes(pathname)
    || FOOTERLESS_PREFIXES.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));
}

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
  if (IsFooterless(pathname)) return null;
  return <Footer />;
}
