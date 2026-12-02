/**
 * Pieces shared by the tables of people: avatar initials and the label of a stacked cell.
 *
 * @module
 */

/** `"MM"` for Maria Membro. */
export function Initials({ firstName, lastName }: { firstName: string; lastName: string }): string {
  return `${firstName.charAt(0)}${lastName.charAt(0)}`.toUpperCase();
}

/** Label shown before a value when the table is stacked, where the header row is hidden. */
export function CellLabel({ children }: { children: string }) {
  return <span aria-hidden className="cell-label">{children}</span>;
}
