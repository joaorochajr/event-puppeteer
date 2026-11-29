/**
 * "Todos os Usuários" (Superadmin, global context): every account of the
 * system, with a filter for the ones outside any organization. Read-only:
 * roles and removals stay in each organization's "Usuários" page. The page
 * header is drawn here, in every state.
 *
 * @module
 */

"use client";

import { api, ApiErrorMessage } from "@/lib/api/client";
import { Err, Ok } from "@/lib/result";
import { Freshness } from "@/lib/query/options";
import { LoadedQuery } from "@/lib/query/loaded";
import { useLoaded } from "@/lib/query/useLoaded";
import { SectionDenialFor, useDashboard } from "../../DashboardContext";
import { AccessNotice } from "../AccessNotice";
import { GlobalPage } from "../global-page";
import { AllUsersList, type AllUsersListState } from "./AllUsersList";

/** Every account, newest last (as the API sends them). */
export const allUsersQuery = () =>
  LoadedQuery(["dashboard", "global-users"], async () => {
    const result = await api.users.listAll();
    return result.ok ? Ok(result.value) : Err(`Não foi possível carregar os usuários. ${ApiErrorMessage(result.error)}`);
  }, Freshness.short);

/** The page, guarded by the section rules. */
export function GlobalUsersContainer() {
  const { user, orgId } = useDashboard();
  const denial = SectionDenialFor("global-users", user, orgId);
  return (
    <GlobalPage
      title="Todos os Usuários"
      description="Todas as contas do sistema e a organização de cada uma. Use “Sem organização” para ver Superadmins e contas removidas de suas organizações. Para mudar papéis ou remover alguém, entre na organização da pessoa."
    >
      {denial !== null ? <AccessNotice denial={denial} /> : <AllUsers />}
    </GlobalPage>
  );
}

/** The list, loaded from the API. */
function AllUsers() {
  const loaded = useLoaded(allUsersQuery());
  const state: AllUsersListState = loaded.result === null
    ? { status: "loading" }
    : loaded.result.ok ? { status: "ready", users: loaded.result.value } : { status: "error", message: loaded.result.error };
  return <AllUsersList state={state} onRetry={loaded.reload} />;
}
