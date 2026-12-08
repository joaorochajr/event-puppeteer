/**
 * Event Review page of an organization (Moderator+).
 *
 * The header (with the "Moderação" badge) is drawn here, so the `<h1>` is
 * there in every state of the client container.
 *
 * @module
 */

import type { Metadata } from "next";
import { PageHeader } from "@/components/dashboard/page-header";
import { DashboardEventReviewsContainer } from "@/components/dashboard/event-reviews/DashboardEventReviewsContainer";

export const metadata: Metadata = { title: "Eventos em Revisão - Painel" };

/** Heading and description; the client container does the rest. */
export default function Page() {
  return (
    <div className="column gap-[22px]">
      <PageHeader
        badge={{ label: "Moderação", tone: "bad" }}
        title="Eventos em Revisão"
        description="Eventos em que a análise por IA viu algo suspeito no texto, nos links ou no banner (ou que ela não conseguiu analisar). Eles só aparecem no mural e nos totens depois que você aprovar. Seus próprios eventos nunca aparecem aqui."
      />

      <DashboardEventReviewsContainer />
    </div>
  );
}
