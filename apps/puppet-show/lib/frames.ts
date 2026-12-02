/**
 * Which pages bring their own frame, so the site's top bar and footer are left out.
 *
 * @module
 */

/** Paths that take the whole screen (kiosk). */
const FULL_SCREEN_PATHS = ["/display"];

/** Whether `pathname` is a dashboard page, which brings its own navigation. */
export function IsDashboard(pathname: string): boolean {
  return pathname === "/dashboard" || pathname.startsWith("/dashboard/");
}

/** Whether `pathname` is shown without the site's top bar and footer. */
export function IsFrameless(pathname: string): boolean {
  return FULL_SCREEN_PATHS.includes(pathname) || IsDashboard(pathname);
}
