/**
 * Previous/next controls under a paged list, with the range shown and the
 * total ("26–50 de 132").
 *
 * @module
 */

import { MdChevronLeft, MdChevronRight } from "react-icons/md";

/** Props of {@link Pagination}. */
export type PaginationProps = {
  /** Current page, from 1. */
  page: number;
  /** Items per page. */
  pageSize: number;
  /** Items across every page. */
  total: number;
  /** While true both buttons are disabled (a page is loading). */
  busy: boolean;
  onPageChange: (page: number) => void;
};

/** How many pages `total` items fill (at least one, so an empty list reads "página 1 de 1"). */
export function PageCount(total: number, pageSize: number): number {
  return Math.max(1, Math.ceil(total / pageSize));
}

/** The range, the page number and the two buttons. */
export function Pagination({ page, pageSize, total, busy, onPageChange }: PaginationProps) {
  const pages = PageCount(total, pageSize);
  const first = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const last = Math.min(page * pageSize, total);

  return (
    <nav aria-label="Paginação" className="flex flex-wrap items-center justify-between gap-3 border-t border-[color:var(--line)] px-5 py-3.5">
      <p className="t3 text-[13px]">
        {first}–{last} de {total} · página {page} de {pages}
      </p>
      <span className="flex gap-2">
        <button
          type="button"
          disabled={busy || page <= 1}
          onClick={() => onPageChange(page - 1)}
          className="button focus-ring min-h-11 px-3 text-[13px]"
        >
          <MdChevronLeft aria-hidden className="h-4 w-4" /> Anterior
        </button>
        <button
          type="button"
          disabled={busy || page >= pages}
          onClick={() => onPageChange(page + 1)}
          className="button focus-ring min-h-11 px-3 text-[13px]"
        >
          Próxima <MdChevronRight aria-hidden className="h-4 w-4" />
        </button>
      </span>
    </nav>
  );
}
