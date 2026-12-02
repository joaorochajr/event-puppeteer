/**
 * Every user of the system (Superadmin, global context).
 *
 * @module
 */

import type { Metadata } from "next";
import { GlobalUsersContainer } from "@/components/dashboard/global/users/GlobalUsersContainer";

export const metadata: Metadata = { title: "Todos os Usuários - Painel" };

/** The client container draws the header, the filters, the table and the pagination. */
export default function Page() {
  return <GlobalUsersContainer />;
}
