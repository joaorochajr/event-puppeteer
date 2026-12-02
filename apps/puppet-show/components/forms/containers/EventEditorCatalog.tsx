/**
 * What the creation and the edit editors share: the tag and link-label catalogs,
 * the creation of free-form tags and the device position.
 *
 * @module
 */

"use client";

import { useQueryClient } from "@tanstack/react-query";
import type { Coordinates } from "../EventFormBasics";
import { ErrorAlert, LoadingMessage } from "@/components/ui/Feedback";
import { api, ApiErrorMessage } from "@/lib/api/client";
import type { Tag } from "@/lib/api/schemas";
import { linkLabelsQuery, tagsQuery } from "@/lib/query/queries";
import { useApiQuery } from "@/lib/query/useApiQuery";
import { Err, Ok, type Result } from "@/lib/result";

/** Message for each way the browser can fail to give a position. */
function GeolocationMessage(error: GeolocationPositionError): string {
  if (error.code === error.PERMISSION_DENIED)
    return "Permissão de localização negada. Autorize o acesso à localização nas configurações do navegador (ele só é oferecido em endereços https) ou digite as coordenadas.";
  if (error.code === error.POSITION_UNAVAILABLE)
    return "O dispositivo não conseguiu determinar sua localização. Tente de novo ou digite as coordenadas.";
  if (error.code === error.TIMEOUT)
    return "A localização demorou demais para chegar. Tente de novo ou digite as coordenadas.";
  return `Não foi possível obter a localização: ${error.message}`;
}

/** Asks the browser for the device position. */
export function ReadPosition(): Promise<Result<Coordinates, string>> {
  if (!("geolocation" in navigator))
    return Promise.resolve(Err("Este navegador não informa a localização. Digite as coordenadas."));

  return new Promise((resolve) => {
    navigator.geolocation.getCurrentPosition(
      (position) => resolve(Ok({ latitude: position.coords.latitude, longitude: position.coords.longitude })),
      (error) => resolve(Err(GeolocationMessage(error))),
      { enableHighAccuracy: true, timeout: 15_000 },
    );
  });
}

/**
 * What both the creation and the edit editors need from the API: the tag and
 * link-label catalogs, a way to load them again, and the creation of free-form
 * tags (kept in the shared catalog cache).
 */
export function useEventEditorCatalog() {
  const client = useQueryClient();
  const tags = useApiQuery(tagsQuery());
  const linkLabels = useApiQuery(linkLabelsQuery());

  function reloadCatalog() {
    tags.refetch();
    linkLabels.refetch();
  }

  /** Adds `tag` to the catalog the form offers (and every other screen), unless it's already there. */
  function remember(tag: Tag) {
    client.setQueryData(tagsQuery().queryKey, (current) => {
      if (current === undefined || !current.ok || current.value.some((known) => known.id === tag.id)) return current;
      return Ok([...current.value, tag]);
    });
  }

  async function createTag(name: string): Promise<Result<Tag, string>> {
    const created = await api.tags.create(name, false);
    if (created.ok) {
      remember(created.value);
      return Ok(created.value);
    }
    if (created.error.kind !== "http" || created.error.status !== 409)
      return Err(`Não foi possível criar a tag. ${ApiErrorMessage(created.error)}`);

    const all = await api.tags.list();
    if (!all.ok) return Err(`A tag já existe, mas não foi possível carregá-la. ${ApiErrorMessage(all.error)}`);
    client.setQueryData(tagsQuery().queryKey, Ok(all.value));

    const wanted = name.trim().toLocaleLowerCase("pt-BR");
    const existing = all.value.find((tag) => tag.name.trim().toLocaleLowerCase("pt-BR") === wanted);
    if (existing === undefined)
      return Err("O servidor diz que essa tag já existe, mas ela não aparece na lista de tags. Tente outro nome.");
    return Ok(existing);
  }

  return { tags, linkLabels, reloadCatalog, createTag };
}

/** The message while the catalogs load or why they failed, with a retry; `null` once both are there. */
export function CatalogGate({ catalog }: { catalog: ReturnType<typeof useEventEditorCatalog> }) {
  const { tags, linkLabels, reloadCatalog } = catalog;
  if (tags.value !== null && linkLabels.value !== null) return null;
  const message = tags.error !== null
    ? `Não foi possível carregar as tags. ${ApiErrorMessage(tags.error)}`
    : linkLabels.error !== null
      ? `Não foi possível carregar os tipos de link. ${ApiErrorMessage(linkLabels.error)}`
      : null;
  if (message === null) return <LoadingMessage>Carregando tags e tipos de link...</LoadingMessage>;
  return (
    <div className="column gap-3">
      <ErrorAlert>{message}</ErrorAlert>
      <button type="button" onClick={reloadCatalog} className="button self-start">Tentar de novo</button>
    </div>
  );
}
