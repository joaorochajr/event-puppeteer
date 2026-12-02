/**
 * `/eventos/<id>/editar`: its creator or a Superadmin edits an event.
 *
 * @module
 */

import type { Metadata } from "next";
import Link from "next/link";
import { MdArrowBack } from "react-icons/md";
import { EventPath, OrgParam } from "@/lib/eventPath";
import { EventEditContainer } from "@/components/events/EventEditContainer";

export const metadata: Metadata = {
  title: "Editar evento",
};

/** Page shell (back link, caption, title and the editor card); the session check and the editor run on the client. */
export default async function EditEventPage(props: PageProps<"/eventos/[id]/editar">) {
  const { id } = await props.params;
  const orgId = OrgParam((await props.searchParams).org);

  return (
    <main className="flex-1 w-full px-4 py-6 sm:px-6 sm:py-10">
      <div className="mx-auto w-full max-w-2xl column gap-5">
        <Link
          href={EventPath({ id, orgId })}
          className="t2 row min-h-11 self-start gap-2 rounded-xl font-medium transition-colors hover:text-foreground focus-ring"
        >
          <MdArrowBack aria-hidden className="icon" />
          Voltar ao evento
        </Link>
        <div className="column gap-1.5">
          <span className="caption">Editar evento</span>
          <h1 className="h1">Editar evento</h1>
        </div>
        <div className="glass-strong rounded-[28px] p-5 sm:p-6">
          <EventEditContainer eventId={id} orgId={orgId} />
        </div>
      </div>
    </main>
  );
}
