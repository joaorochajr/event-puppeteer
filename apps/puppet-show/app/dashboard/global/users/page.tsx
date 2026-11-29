/**
 * Every account of the system (Superadmin, global context).
 *
 * @module
 */

import type { Metadata } from "next";
import { GlobalUsersContainer } from "@/components/dashboard/global/users/GlobalUsersContainer";

export const metadata: Metadata = { title: "Todos os Usuários - Painel" };

/** The client container draws the header (with the "Sistema Global" badge) and the content. */
export default function Page() {
  return <GlobalUsersContainer />;
}
