/**
 * Every account of the system, for the Superadmin: a glass panel with the
 * count, a filter ("Todos" or "Sem organização"), a search by name or email and
 * one row per account (name and email, organization, role, situation).
 *
 * "Sem organização" lists the accounts not active in any organization:
 * Superadmins (who belong to none) and accounts an admin removed from their
 * organization (the row still says where they were). In a narrow content
 * column the rows stack into cards.
 *
 * @module
 */

"use client";

import { useState } from "react";
import { MdPeople } from "react-icons/md";
import type { UserAccount } from "@/lib/api/schemas";
import { ErrorAlert, LoadingMessage } from "@/components/ui/Feedback";
import { ROLE_LABELS } from "../../roleLabels";
import { FormatDay } from "../../audit/instant";

/** What the list has to show. */
export type AllUsersListState =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; users: UserAccount[] };

/** Which accounts are shown. */
export type AllUsersFilter = "all" | "without-organization";

export type AllUsersListProps = {
  state: AllUsersListState;
  onRetry: () => void;
  /** Starting filter (stories). */
  initialFilter?: AllUsersFilter;
};

const FILTERS: Array<{ id: AllUsersFilter; label: string }> = [
  { id: "all", label: "Todos" },
  { id: "without-organization", label: "Sem organização" },
];

const COL_ORG = "w-[220px] shrink-0 full-narrow";
const COL_ROLE = "w-[130px] shrink-0 full-narrow";
const COL_STATUS = "w-[200px] shrink-0 full-narrow";

/** Lower case without accents, for the search. */
function Plain(text: string): string {
  return text.normalize("NFD").replace(/[̀-ͯ]/g, "").toLocaleLowerCase("pt-BR");
}

/** "1 usuário" / "N usuários". */
function CountLabel(count: number): string {
  return count === 1 ? "1 usuário" : `${count} usuários`;
}

/** The organization column: where the account is, or why it is in none. */
function OrganizationText(user: UserAccount): string {
  if (user.role === "Superadmin") return "Nenhuma (Superadmin)";
  if (user.removedAt !== undefined) return user.organizationName === undefined ? "Nenhuma (removido)" : `Nenhuma (era de ${user.organizationName})`;
  return user.organizationName ?? "Organização desconhecida";
}

/** Badges of the account's situation. */
function StatusBadges({ user }: { user: UserAccount }) {
  const badges: Array<{ label: string; className: string }> = [];
  if (user.removedAt !== undefined) badges.push({ label: `Removido em ${FormatDay(user.removedAt)}`, className: "b-bad" });
  else badges.push({ label: "Ativo", className: "b-ok" });
  if (!user.emailVerified) badges.push({ label: "Email não confirmado", className: "b-warn" });
  if (user.isShadowBanned) badges.push({ label: "Shadow ban", className: "b-bad" });
  return (
    <span className="flex flex-wrap gap-1">
      {badges.map((badge) => <span key={badge.label} className={`badge ${badge.className}`}>{badge.label}</span>)}
    </span>
  );
}

/** The list with loading, error and empty states. */
export function AllUsersList({ state, onRetry, initialFilter = "all" }: AllUsersListProps) {
  const [filter, setFilter] = useState<AllUsersFilter>(initialFilter);
  const [search, setSearch] = useState("");

  if (state.status === "loading") return <LoadingMessage>Carregando usuários...</LoadingMessage>;
  if (state.status === "error") {
    return (
      <div className="column gap-3">
        <ErrorAlert>{state.message}</ErrorAlert>
        <button type="button" onClick={onRetry} className="button self-start">Tentar de novo</button>
      </div>
    );
  }

  const wanted = Plain(search.trim());
  const shown = state.users
    .filter((user) => filter === "all" || !user.inOrganization)
    .filter((user) => wanted === "" || Plain(`${user.firstName} ${user.lastName} ${user.email}`).includes(wanted));

  return (
    <section aria-labelledby="all-users-count" className="glass overflow-hidden rounded-[26px]">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[color:var(--line)] px-4 py-3.5">
        <p id="all-users-count" className="text-[15px] font-semibold">{CountLabel(shown.length)}</p>
        <div className="flex flex-wrap items-center gap-2">
          <label className="sr-only" htmlFor="all-users-search">Buscar por nome ou email</label>
          <input
            id="all-users-search"
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Buscar por nome ou email"
            className="input min-h-10 w-[240px] max-w-full"
          />
          <div role="group" aria-label="Filtrar usuários" className="segmented">
            {FILTERS.map((option) => (
              <button key={option.id} type="button" aria-pressed={filter === option.id} onClick={() => setFilter(option.id)} className="whitespace-nowrap text-[13px]">
                {option.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div aria-hidden className="hide-narrow row gap-4 px-4 py-3 caption">
        <span className="min-w-0 flex-1">Pessoa</span>
        <span className={COL_ORG}>Organização</span>
        <span className={COL_ROLE}>Papel</span>
        <span className={COL_STATUS}>Situação</span>
      </div>

      {shown.length === 0 ? (
        <div className="column items-center gap-2 border-t border-[color:var(--line)] px-4 py-8 text-center">
          <MdPeople aria-hidden className="t3 h-6 w-6" />
          <p className="t2">
            {filter === "without-organization" ? "Nenhuma conta fora de organizações." : "Nenhum usuário encontrado."}
          </p>
        </div>
      ) : (
        <ul aria-label="Usuários">
          {shown.map((user) => (
            <li key={user.id} className="stack-narrow row gap-4 border-t border-[color:var(--line)] px-4 py-3">
              <div className="column min-w-0 flex-1 gap-0.5">
                <span className="min-w-0 break-words text-[15px] font-semibold">{user.firstName} {user.lastName}</span>
                <span className="t3 min-w-0 break-all text-[13px]">{user.email}</span>
                <span className="t3 text-[12px]">Conta criada em {FormatDay(user.createdAt)}</span>
              </div>
              <div className={`${COL_ORG} row items-start gap-2`}>
                <span className="cell-label">Organização</span>
                <span className="min-w-0 break-words text-sm">{OrganizationText(user)}</span>
              </div>
              <div className={`${COL_ROLE} row items-start gap-2`}>
                <span className="cell-label">Papel</span>
                <span className="text-sm">{ROLE_LABELS[user.role]}</span>
              </div>
              <div className={`${COL_STATUS} row items-start gap-2`}>
                <span className="cell-label">Situação</span>
                <StatusBadges user={user} />
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
