/**
 * Addresses of an event's pages. An event of an organization other than the
 * viewer's feed (a Superadmin managing it) is addressed with `?org=<id>`.
 *
 * @module
 */

/** An event and, when it isn't in the viewer's feed organization, whose it is (`null` otherwise). */
export type EventAddress = { id: string; orgId: string | null };

/** The query that names the event's organization, or nothing. */
function OrgQuery({ orgId }: EventAddress): string {
  return orgId === null ? "" : `?org=${encodeURIComponent(orgId)}`;
}

/** The event's page. */
export function EventPath(address: EventAddress): string {
  return `/eventos/${encodeURIComponent(address.id)}${OrgQuery(address)}`;
}

/** The event's editor. */
export function EventEditPath(address: EventAddress): string {
  return `/eventos/${encodeURIComponent(address.id)}/editar${OrgQuery(address)}`;
}

/** The organization named by a page's `org` search parameter; `null` when it has none. */
export function OrgParam(value: string | string[] | undefined): string | null {
  return typeof value === "string" && value !== "" ? value : null;
}
