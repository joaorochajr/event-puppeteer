/**
 * Every person of the system on one page of the listing: avatar, name and
 * e-mail, organization (or "Sistema Global" for a Superadmin), role, whether
 * the e-mail was confirmed and the last access. Read-only: roles are changed
 * inside each organization's "Usuários" page.
 *
 * A table that becomes stacked cards when the dashboard column is narrow
 * (`.rtable`); the container draws the card around it.
 *
 * @module
 */

import type { UserAccount } from "@/lib/api/schemas";
import { FormatInstant } from "../../audit/instant";
import { ROLE_LABELS } from "../../roleLabels";

/** Props of {@link AllUsersList}. */
export type AllUsersListProps = {
  /** The people of the current page, in the order the API gave. */
  users: UserAccount[];
  /** Name of each organization by id; an id missing here is shown as is. */
  organizationNames: ReadonlyMap<string, string>;
};

/** `"MM"` for Maria Membro. */
function Initials(user: UserAccount): string {
  return `${user.firstName.charAt(0)}${user.lastName.charAt(0)}`.toUpperCase();
}

/** Label shown before a value when the table is stacked, where the header row is hidden. */
function CellLabel({ children }: { children: string }) {
  return <span aria-hidden className="cell-label">{children}</span>;
}

/** Where the person works: their organization's name, or the global context for a Superadmin. */
function OrganizationCell({ user, organizationNames }: { user: UserAccount; organizationNames: ReadonlyMap<string, string> }) {
  if (user.role === "Superadmin") return <span className="t2">Sistema Global</span>;
  const name = organizationNames.get(user.organizationId);
  if (name === undefined) return <span className="t2 break-all">Organização {user.organizationId}</span>;
  return <span className="break-words">{name}</span>;
}

/** The table of people of one page. */
export function AllUsersList({ users, organizationNames }: AllUsersListProps) {
  return (
    <table className="rtable text-sm">
      <caption className="sr-only">Usuários do sistema</caption>
      <thead>
        <tr>
          <th scope="col" className="pl-5">Nome</th>
          <th scope="col">Organização</th>
          <th scope="col">Papel</th>
          <th scope="col">E-mail</th>
          <th scope="col" className="pr-5">Último acesso</th>
        </tr>
      </thead>
      <tbody>
        {users.map((user) => (
          <tr key={user.id}>
            <th scope="row" className="pl-5 font-normal">
              <span className="flex min-w-0 items-center gap-3">
                <span aria-hidden className="avatar">{Initials(user)}</span>
                <span className="column min-w-0 leading-snug">
                  <span className="font-semibold break-words">{user.firstName} {user.lastName}</span>
                  <span className="t3 text-[13px] break-all">{user.email}</span>
                </span>
              </span>
            </th>
            <td>
              <CellLabel>Organização</CellLabel>
              <OrganizationCell user={user} organizationNames={organizationNames} />
            </td>
            <td>
              <CellLabel>Papel</CellLabel>
              <span className={`badge ${user.role === "Superadmin" ? "b-violet" : "b-neutral"}`}>{ROLE_LABELS[user.role]}</span>
            </td>
            <td>
              <CellLabel>E-mail</CellLabel>
              {user.emailVerified
                ? <span className="badge b-ok">Confirmado</span>
                : <span className="badge b-warn">Não confirmado</span>}
            </td>
            <td className="pr-5">
              <CellLabel>Último acesso</CellLabel>
              {user.lastSeenAt === null
                ? <span className="t3">Nunca acessou</span>
                : <time dateTime={user.lastSeenAt}>{FormatInstant(user.lastSeenAt)}</time>}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
