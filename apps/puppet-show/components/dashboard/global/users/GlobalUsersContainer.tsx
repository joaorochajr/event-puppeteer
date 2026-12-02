/**
 * "Todos os Usuários" (Superadmin, global context): every person of the
 * system, Superadmins included, whatever their organization, a page at a
 * time. Searches name or e-mail (the API ignores accents and case), filters by
 * role, and shows whether each person confirmed their e-mail and when they
 * last accessed the system. Changing the search or the role goes back to page 1.
 *
 * @module
 */

"use client";

import { useEffect, useState } from "react";
import { api, ApiErrorMessage } from "@/lib/api/client";
import type { UserAccountPage, UserRole } from "@/lib/api/schemas";
import { Err, Ok, type Result } from "@/lib/result";
import { Freshness } from "@/lib/query/options";
import { LoadedQuery } from "@/lib/query/loaded";
import { organizationsQuery } from "@/lib/query/queries";
import { useApiQuery } from "@/lib/query/useApiQuery";
import { useLoaded } from "@/lib/query/useLoaded";
import { ErrorAlert, LoadingMessage } from "@/components/ui/Feedback";
import { SectionDenialFor, useDashboard } from "../../DashboardContext";
import { PageHeader } from "../../page-header";
import { ROLE_LABELS } from "../../roleLabels";
import { AccessNotice } from "../AccessNotice";
import { AllUsersList } from "./AllUsersList";
import { AllUsersToolbar } from "./AllUsersToolbar";
import { Pagination } from "./Pagination";

/** People per page. */
export const ALL_USERS_PAGE_SIZE = 25;

/** Time without typing before the search runs. */
const SEARCH_DELAY_MS = 300;

/** What the listing asks the API for. */
type Filter = { page: number; search: string; role: UserRole | null };

/** Loads one page of the listing. */
async function LoadPage(filter: Filter): Promise<Result<UserAccountPage, string>> {
  const page = await api.users.listAll({
    page: filter.page,
    pageSize: ALL_USERS_PAGE_SIZE,
    ...(filter.search === "" ? {} : { search: filter.search }),
    ...(filter.role === null ? {} : { role: filter.role }),
  });
  if (!page.ok) return Err(`Não foi possível carregar os usuários. ${ApiErrorMessage(page.error)}`);
  return Ok(page.value);
}

/** One page of the system-wide listing. */
export const allUsersQuery = (filter: Filter) =>
  LoadedQuery(["dashboard", "global-users", filter.page, filter.search, filter.role], () => LoadPage(filter), Freshness.short);

/** Title and description of the page. */
function UsersHeader() {
  return (
    <PageHeader
      badge={{ label: "Sistema Global", tone: "info" }}
      title="Todos os Usuários"
      description="Todas as pessoas do sistema, inclusive Superadmins, de qualquer organização. Para mudar o papel de alguém, troque o contexto para a organização da pessoa e abra Usuários."
    />
  );
}

/** The page, guarded by the section rules. */
export function GlobalUsersContainer() {
  const { user, orgId } = useDashboard();
  const denial = SectionDenialFor("global-users", user, orgId);
  if (denial !== null) return <><UsersHeader /><AccessNotice denial={denial} /></>;
  return <AllUsers />;
}

/** What the result line under the title says. */
function StatusText(page: UserAccountPage, filter: Filter): string {
  const filters = [
    filter.search === "" ? null : `para “${filter.search}”`,
    filter.role === null ? null : `do tipo ${ROLE_LABELS[filter.role]}`,
  ].filter((part) => part !== null).join(" ");
  if (page.total === 0) return filters === "" ? "Nenhum usuário no sistema." : `Nenhum usuário ${filters}.`;
  return `${page.total} ${page.total === 1 ? "usuário" : "usuários"}${filters === "" ? "" : ` ${filters}`}.`;
}

/** Search, filter, table and pagination. */
function AllUsers() {
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<Filter>({ page: 1, search: "", role: null });
  const loaded = useLoaded(allUsersQuery(filter));
  const organizations = useApiQuery(organizationsQuery());

  useEffect(() => {
    const typed = search.trim();
    const timer = setTimeout(() => {
      setFilter((current) => current.search === typed ? current : { ...current, page: 1, search: typed });
    }, SEARCH_DELAY_MS);
    return () => clearTimeout(timer);
  }, [search]);

  const organizationNames = new Map((organizations.value ?? []).map((org) => [org.id, org.name]));
  const result = loaded.result;
  const searching = loaded.fetching || filter.search !== search.trim();

  return (
    <div className="column gap-[22px]">
      <UsersHeader />

      {organizations.error !== null && (
        <ErrorAlert>
          Não foi possível carregar os nomes das organizações; elas aparecem pelo identificador. {ApiErrorMessage(organizations.error)}
        </ErrorAlert>
      )}

      <section aria-labelledby="all-users-title" className="glass overflow-hidden rounded-[26px]">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[color:var(--line)] px-5 py-4">
          <div className="column min-w-0 gap-0.5">
            <h2 id="all-users-title" className="text-[15px] font-semibold">Usuários do sistema</h2>
            {result !== null && result.ok && (
              <p role="status" className="t3 text-[13px]">{searching ? "Buscando..." : StatusText(result.value, filter)}</p>
            )}
          </div>
          <AllUsersToolbar
            search={search}
            role={filter.role}
            onSearchChange={setSearch}
            onRoleChange={(role) => setFilter((current) => ({ ...current, page: 1, role }))}
          />
        </div>

        {result === null || organizations.loading ? (
          <LoadingMessage>Carregando usuários...</LoadingMessage>
        ) : !result.ok ? (
          <div className="column gap-3 p-5">
            <ErrorAlert>{result.error}</ErrorAlert>
            <button type="button" onClick={loaded.reload} className="button self-start">Tentar de novo</button>
          </div>
        ) : (
          <div className={`transition-opacity ${searching ? "opacity-60" : ""}`} aria-busy={searching}>
            {result.value.items.length === 0 ? (
              <p className="t2 px-5 py-10 text-center text-sm">
                {result.value.total === 0 ? "Confira a grafia ou mude o tipo de usuário." : "Esta página está vazia. Volte para a anterior."}
              </p>
            ) : (
              <AllUsersList users={result.value.items} organizationNames={organizationNames} />
            )}
            <Pagination
              page={result.value.page}
              pageSize={result.value.pageSize}
              total={result.value.total}
              busy={searching}
              onPageChange={(page) => setFilter((current) => ({ ...current, page }))}
            />
          </div>
        )}
      </section>
    </div>
  );
}
