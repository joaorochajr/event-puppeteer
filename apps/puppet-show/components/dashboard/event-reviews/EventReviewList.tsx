/**
 * Events waiting in Event Review, as glass cards: the banner (blurred until
 * the reviewer reveals it), the title, description, place, days and links as
 * the author wrote them, who published it, and what the AI review said about
 * the text and about the banner (or that it could not check them). Recusar
 * and Aprovar sit side by side at the bottom.
 *
 * The component is presentational: the container sends the decisions.
 *
 * @module
 */

"use client";

import { useState } from "react";
import { MdCheck, MdSmartToy, MdVisibility, MdWarningAmber } from "react-icons/md";
import { ImageWithPlaceholder } from "@/components/ui/ImageWithPlaceholder";
import type { AiFinding, EventReviewItem } from "@/lib/api/schemas";
import { SortedDays, TimeRange } from "@/domain/schedule";
import { FromISODate } from "@/utils/date";
import { FormatInstant } from "../audit/instant";

export type EventReviewListProps = {
  items: EventReviewItem[];
  /** Event whose decision is being sent. */
  busyId: string | null;
  onApprove: (item: EventReviewItem) => void;
  /** Asks to reject (the container confirms first). */
  onReject: (item: EventReviewItem) => void;
};

/** The banner behind its Placeholder until the reviewer reveals it. */
function RevealableBanner({ item }: { item: EventReviewItem }) {
  const [revealed, setRevealed] = useState(false);
  const banner = item.event.banner;
  if (banner === undefined) {
    return <p className="t3 well rounded-2xl p-3.5 text-sm">Este evento não tem banner.</p>;
  }
  const subject = `Banner do evento “${item.event.title}”`;
  const url = item.bannerPreviewUrl ?? banner.url;
  return (
    <div className="relative w-full">
      <ImageWithPlaceholder
        image={revealed && url !== undefined ? { url, thumbhash: banner.thumbhash } : { thumbhash: banner.thumbhash }}
        alt={revealed ? subject : `${subject} (oculto até ser revelado)`}
        className="aspect-video w-full rounded-[18px]"
      />
      {!revealed && url !== undefined && (
        <div className="absolute inset-0 grid place-items-center p-3">
          <button type="button" onClick={() => setRevealed(true)} className="button glass-photo focus-ring rounded-full px-[18px] font-semibold">
            <MdVisibility aria-hidden className="h-[17px] w-[17px]" /> Revelar banner<span className="sr-only"> do evento {item.event.title}</span>
          </button>
        </div>
      )}
    </div>
  );
}

/** What the AI said about one part, in plain words. */
function Finding({ title, finding }: { title: string; finding: AiFinding }) {
  if (finding.notScreened) {
    return (
      <div className="notice n-warn">
        <MdWarningAmber aria-hidden className="mt-px h-[18px] w-[18px] shrink-0" />
        <div className="column min-w-0 gap-1">
          <p><strong>{title}:</strong> a IA não conseguiu analisar. Revise com atenção.</p>
          {finding.reason !== undefined && <p className="mono text-xs break-words">Motivo técnico: {finding.reason}</p>}
        </div>
      </div>
    );
  }
  return (
    <div className={`well column gap-2 rounded-2xl p-3.5 ${finding.flagged ? "" : "opacity-80"}`}>
      <p className="caption row gap-1.5">
        <MdSmartToy aria-hidden className="h-4 w-4" /> {title}: {finding.flagged ? "a IA pediu revisão" : "a IA não viu problema"}
      </p>
      {finding.categories.length > 0 && (
        <ul className="flex flex-wrap gap-1.5" aria-label={`Suspeitas (${title.toLowerCase()})`}>
          {finding.categories.map((category) => (
            <li key={category} className="badge b-bad">{category}</li>
          ))}
        </ul>
      )}
      {finding.reason !== undefined && <p className="text-sm break-words">{finding.reason}</p>}
    </div>
  );
}

/** Where the banner stands in Image Review, when that matters to the reviewer. */
function BannerImageNote({ item }: { item: EventReviewItem }) {
  if (item.bannerImageState === "in_review")
    return <p className="t3 text-[13px]">O banner também está em “Imagens em Revisão”: aprovar o evento não aprova a imagem.</p>;
  if (item.bannerImageState === "rejected")
    return <p className="t3 text-[13px]">O banner foi rejeitado na revisão de imagens: ele não aparece para ninguém.</p>;
  return null;
}

/** The queue, or an empty state. */
export function EventReviewList({ items, busyId, onApprove, onReject }: EventReviewListProps) {
  if (items.length === 0) {
    return (
      <div className="glass column items-center gap-2 rounded-[26px] px-6 py-14 text-center">
        <span aria-hidden className="c-ok grid h-14 w-14 place-items-center rounded-[18px] bg-[var(--ok-bg)]">
          <MdCheck className="h-[26px] w-[26px]" />
        </span>
        <h2 className="h2 mt-2">Nenhum evento aguardando revisão</h2>
        <p className="t2">Quando a análise por IA desconfiar de um evento, ele aparece aqui e só vai para o mural depois da sua decisão.</p>
      </div>
    );
  }

  return (
    <section aria-labelledby="event-review-title" className="column gap-3">
      <h2 id="event-review-title" className="sr-only">Aguardando revisão ({items.length})</h2>
      <ul className="grid gap-4 [grid-template-columns:repeat(auto-fill,minmax(min(440px,100%),1fr))]">
        {items.map((item) => {
          const { event } = item;
          const busy = busyId === event.id;
          const author = event.author === undefined ? "autor desconhecido" : `${event.author.firstName} ${event.author.lastName} (${event.author.email})`;
          return (
            <li key={event.id} className="glass column gap-4 rounded-[26px] p-4">
              <RevealableBanner item={item} />

              <div className="column gap-1">
                <h3 className="h2 text-[19px] break-words">{event.title}</h3>
                <p className="t3 text-[13px] break-words">
                  Publicado por {author} em {FormatInstant(event.createdAt)}
                  {event.updatedAt !== undefined && <> · editado em {FormatInstant(event.updatedAt)}</>}
                </p>
              </div>

              <div className="column gap-2 text-sm">
                <p className="t2 whitespace-pre-line break-words">{event.description}</p>
                <p className="break-words"><span className="t3">Local:</span> {event.location}</p>
                <ul className="mono t2 text-[13px]" aria-label="Dias">
                  {SortedDays(event.schedule).map((day) => (
                    <li key={day.date}>
                      {FromISODate(day.date)}, {TimeRange(day)}
                      {day.description !== undefined && <p className="font-sans whitespace-pre-line break-words">{day.description}</p>}
                    </li>
                  ))}
                </ul>
                {event.links.length > 0 && (
                  <ul className="column gap-0.5" aria-label="Links">
                    {/* Shown as text, never as links: they may be the malicious part. */}
                    {event.links.map((link) => <li key={`${link.labelId}-${link.url}`} className="mono text-[13px] break-all">{link.url}</li>)}
                  </ul>
                )}
              </div>

              {item.text !== undefined && <Finding title="Texto" finding={item.text} />}
              {item.banner !== undefined && <Finding title="Banner e texto" finding={item.banner} />}
              {item.text === undefined && item.banner === undefined && (
                <p className="t3 text-sm">Este evento foi recusado antes e o autor o alterou: confira de novo.</p>
              )}
              <BannerImageNote item={item} />

              <div className="mt-auto grid grid-cols-2 gap-2">
                <button type="button" disabled={busy} onClick={() => onReject(item)} className="button danger-soft focus-ring min-h-12">
                  Recusar<span className="sr-only"> {event.title}</span>
                </button>
                <button type="button" disabled={busy} onClick={() => onApprove(item)} className="button main focus-ring min-h-12">
                  Aprovar<span className="sr-only"> {event.title}</span>
                </button>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
