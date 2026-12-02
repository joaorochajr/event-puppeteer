/**
 * Keeps what was typed in the event editor, so closing the page by accident
 * doesn't lose it: the draft is saved in `localStorage` (one per organization)
 * together with the step being filled in on every change, loaded when the editor opens again, and removed only once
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
  | { kind: "banner-unreadable" };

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

/** Storage key for the draft of an event in `orgId`. */
function Key(orgId: string): string {
  return `puppet-show:event-draft:${orgId}`;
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

/** Reads the draft saved for `orgId`; `null` when there is none. */
export function ReadEventDraft(orgId: string): Result<EventDraft | null, DraftError> {
  let raw: string | null;
  try {
    raw = window.localStorage.getItem(Key(orgId));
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

/**
 * Saves `draft` as the draft for `orgId`. `bannerUrl` is the banner already
 * encoded by a previous save, reused while the banner is the same Blob.
 */
export async function SaveEventDraft(
  orgId: string,
  { data, step }: EventDraft,
  bannerUrl: { blob: Blob; url: string } | null,
): Promise<Result<{ blob: Blob; url: string } | null, DraftError>> {
  let encoded: { blob: Blob; url: string } | null = null;
  if (data.banner !== null) {
    if (bannerUrl !== null && bannerUrl.blob === data.banner) encoded = bannerUrl;
    else {
      const url = await BlobToDataUrl(data.banner);
      if (!url.ok) return url;
      encoded = { blob: data.banner, url: url.value };
    }
  }
  try {
    window.localStorage.setItem(Key(orgId), JSON.stringify({ ...data, banner: encoded === null ? null : encoded.url, step }));
    return Ok(encoded);
  } catch {
    return Err({ kind: "storage-unavailable" });
  }
}

/** Removes the draft for `orgId`. */
export function ClearEventDraft(orgId: string): Result<void, DraftError> {
  try {
    window.localStorage.removeItem(Key(orgId));
    return Ok(undefined);
  } catch {
    return Err({ kind: "storage-unavailable" });
  }
}

/** What to tell the person for each {@link DraftError}. */
export function DraftErrorMessage(error: DraftError): string {
  if (error.kind === "storage-unavailable")
    return "O navegador bloqueou ou esgotou o armazenamento local: o que você preencher não será guardado se a página for fechada.";
  if (error.kind === "banner-unreadable")
    return "Não foi possível guardar o banner no rascunho: ele terá de ser escolhido de novo se a página for fechada.";
  return "O rascunho guardado deste evento estava ilegível e foi ignorado.";
}
