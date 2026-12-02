/**
 * Keeps what was typed in the event editor, so closing the page by accident
 * doesn't lose it: the draft is saved in `localStorage` (one per person and
 * organization) together with the step being filled in on every change, loaded when the editor opens again, and removed only once
 * the event is created.
 *
 * The banner is kept as a data URL. The browser may refuse storage (blocked or
 * full) and a stored draft may be unreadable; both come back as values so the
 * editor can tell the person.
 *
 * @module
 */

import { z } from "zod";
import { TagSchema } from "@/lib/api/schemas";
import { Err, Ok, type Result } from "@/lib/result";
import { EVENT_FORM_STEPS, type EventFormData } from "@/utils/validation/EventValidation";

/** What the editor keeps between visits: its fields and the step being filled in. */
export type EventDraft = {
  data: EventFormData;
  /** Index into {@link EVENT_FORM_STEPS}. */
  step: number;
};

/** Why a draft could not be read, saved or removed. */
export type DraftError =
  | { kind: "storage-unavailable" }
  | { kind: "invalid-draft" }
  | { kind: "banner-unreadable" }
  /** The text was saved, but the banner didn't fit. */
  | { kind: "banner-too-large" }
  | { kind: "not-removed" };

/** Whose draft it is: drafts are never shared between people using the same browser. */
export type DraftScope = { userId: string; orgId: string };

/** A banner and its `data:` URL. */
export type EncodedBanner = { blob: Blob; url: string };

/** What is stored: the form data with the banner as a data URL. */
const StoredDraftSchema = z.object({
  title: z.string(),
  description: z.string(),
  location: z.string(),
  latitude: z.string(),
  longitude: z.string(),
  days: z.array(z.object({ key: z.string(), date: z.string(), startTime: z.string(), endTime: z.string(), description: z.string() })),
  tags: z.array(TagSchema),
  links: z.array(z.object({ key: z.string(), labelId: z.string(), url: z.string() })),
  banner: z.string().nullable(),
  step: z.number().int().min(0).max(EVENT_FORM_STEPS.length - 1),
});

/** Storage key for the draft of `scope`. */
function Key({ userId, orgId }: DraftScope): string {
  return `puppet-show:event-draft:${userId}:${orgId}`;
}

/** Turns a `data:` URL back into the Blob it encodes. */
function DataUrlToBlob(dataUrl: string): Result<Blob, DraftError> {
  const match = /^data:([^;,]*);base64,(.*)$/.exec(dataUrl);
  if (match === null) return Err({ kind: "invalid-draft" });
  try {
    const binary = atob(match[2]);
    const bytes = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
    return Ok(new Blob([bytes], { type: match[1] }));
  } catch {
    return Err({ kind: "invalid-draft" });
  }
}

/** Encodes `blob` as a `data:` URL. */
function BlobToDataUrl(blob: Blob): Promise<Result<string, DraftError>> {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") resolve(Ok(reader.result));
      else resolve(Err({ kind: "banner-unreadable" }));
    };
    reader.onerror = () => resolve(Err({ kind: "banner-unreadable" }));
    reader.readAsDataURL(blob);
  });
}

/** Reads the draft saved for `scope`; `null` when there is none. */
export function ReadEventDraft(scope: DraftScope): Result<EventDraft | null, DraftError> {
  let raw: string | null;
  try {
    raw = window.localStorage.getItem(Key(scope));
  } catch {
    return Err({ kind: "storage-unavailable" });
  }
  if (raw === null) return Ok(null);

  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    return Err({ kind: "invalid-draft" });
  }
  const parsed = StoredDraftSchema.safeParse(json);
  if (!parsed.success) return Err({ kind: "invalid-draft" });

  const { banner, step, ...rest } = parsed.data;
  if (banner === null) return Ok({ data: { ...rest, banner: null }, step });
  const blob = DataUrlToBlob(banner);
  if (!blob.ok) return blob;
  return Ok({ data: { ...rest, banner: blob.value }, step });
}

/** Encodes `banner` for the draft, reusing `previous` while it is the same Blob. */
export async function EncodeBanner(banner: Blob, previous: EncodedBanner | null): Promise<Result<EncodedBanner, DraftError>> {
  if (previous !== null && previous.blob === banner) return Ok(previous);
  const url = await BlobToDataUrl(banner);
  if (!url.ok) return url;
  return Ok({ blob: banner, url: url.value });
}

/**
 * Saves `draft` for `scope`, with `banner` as its encoded banner. Synchronous, so
 * the caller can check right before it that no newer save has started.
 */
export function SaveEventDraft(scope: DraftScope, { data, step }: EventDraft, banner: EncodedBanner | null): Result<void, DraftError> {
  try {
    window.localStorage.setItem(Key(scope), JSON.stringify({ ...data, banner: banner === null ? null : banner.url, step }));
    return Ok(undefined);
  } catch {
    return Err({ kind: "storage-unavailable" });
  }
}

/** Removes the draft for `scope`. */
export function ClearEventDraft(scope: DraftScope): Result<void, DraftError> {
  try {
    window.localStorage.removeItem(Key(scope));
    return Ok(undefined);
  } catch {
    return Err({ kind: "not-removed" });
  }
}

/** What to tell the person for each {@link DraftError}. */
export function DraftErrorMessage(error: DraftError): string {
  if (error.kind === "storage-unavailable")
    return "O navegador bloqueou ou esgotou o armazenamento local: o que você preencher não será guardado se a página for fechada.";
  if (error.kind === "banner-unreadable")
    return "Não foi possível guardar o banner no rascunho: ele terá de ser escolhido de novo se a página for fechada.";
  if (error.kind === "banner-too-large")
    return "O banner não coube no rascunho: o resto está guardado, mas o banner terá de ser escolhido de novo se a página for fechada.";
  if (error.kind === "not-removed")
    return "O navegador não deixou apagar o rascunho deste evento: ele pode aparecer de novo ao abrir o editor.";
  return "O rascunho guardado deste evento estava ilegível e foi ignorado.";
}
