/**
 * Search and role filter above the system-wide user listing. Presentational:
 * the container debounces the search and asks the API.
 *
 * @module
 */

import { MdSearch } from "react-icons/md";
import { UserRoleSchema, type UserRole } from "@/lib/api/schemas";
import { ROLE_LABELS } from "../../roleLabels";

/** Roles offered by the filter, highest first. */
const ROLES: UserRole[] = ["Superadmin", "Admin", "Moderator", "Member"];

/** Value of the "every role" option. */
const ANY_ROLE = "";

/** Props of {@link AllUsersToolbar}. */
export type AllUsersToolbarProps = {
  /** The search as typed. */
  search: string;
  /** The role kept, or `null` for every role. */
  role: UserRole | null;
  onSearchChange: (search: string) => void;
  onRoleChange: (role: UserRole | null) => void;
};

/** The search box and the role select, side by side (stacked on a phone). */
export function AllUsersToolbar({ search, role, onSearchChange, onRoleChange }: AllUsersToolbarProps) {
  return (
    <div className="flex w-full flex-wrap gap-2 sm:w-auto">
      <div className="relative w-full sm:w-72">
        <label htmlFor="all-users-search" className="sr-only">Buscar por nome ou e-mail</label>
        <MdSearch aria-hidden className="t3 pointer-events-none absolute left-3.5 top-1/2 h-[18px] w-[18px] -translate-y-1/2" />
        <input
          id="all-users-search"
          type="search"
          value={search}
          onChange={(event) => onSearchChange(event.target.value)}
          placeholder="Nome ou e-mail"
          className="input min-h-11 pl-10"
        />
      </div>
      <div className="relative flex w-full sm:w-52">
        <label htmlFor="all-users-role" className="sr-only">Tipo de usuário</label>
        <select
          id="all-users-role"
          value={role === null ? ANY_ROLE : role}
          onChange={(event) => {
            const value = event.target.value;
            if (value === ANY_ROLE) { onRoleChange(null); return; }
            const parsed = UserRoleSchema.safeParse(value);
            if (parsed.success) onRoleChange(parsed.data);
          }}
          className="input min-h-11 appearance-none pr-9"
        >
          <option value={ANY_ROLE}>Todos os tipos</option>
          {ROLES.map((option) => <option key={option} value={option}>{ROLE_LABELS[option]}</option>)}
        </select>
        <svg
          aria-hidden width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2"
          strokeLinecap="round" strokeLinejoin="round"
          className="t2 pointer-events-none absolute right-3 top-1/2 -translate-y-1/2"
        >
          <path d="m6 9 6 6 6-6" />
        </svg>
      </div>
    </div>
  );
}
