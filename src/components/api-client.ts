"use client";
// Browser-side calls to our own /api routes. The Supabase session lives in cookies, so fetch sends it automatically.
// Every route answers { ok: true, data } or { ok: false, error: { message, details } } (src/lib/api.ts).
import { useCallback, useEffect, useState } from "react";
import { PREVIEW } from "./preview/flag";

export class ApiError extends Error {
  constructor(public status: number, message: string, public details?: unknown) {
    super(message);
  }
}

function toLogin() {
  const next = window.location.pathname + window.location.search;
  // A full navigation on purpose: called from plain async code outside React, and it drops any stale client state.
  // eslint-disable-next-line @next/next/no-location-assign-relative-destination
  window.location.assign(`/login?next=${encodeURIComponent(next)}`);
}

type Init = Omit<RequestInit, "body"> & { body?: unknown };

/** JSON bodies are serialised; FormData is sent as multipart. A 401 sends the user to /login. */
export async function api<T>(path: string, init: Init = {}): Promise<T> {
  const { body, headers, ...rest } = init;
  if (PREVIEW) {
    const { previewApi, PreviewError } = await import("./preview/handlers");
    try {
      return (await previewApi(rest.method ?? "GET", path, body)) as T;
    } catch (e) {
      if (e instanceof PreviewError) throw new ApiError(e.status, e.message, e.details);
      throw e;
    }
  }
  const isForm = body instanceof FormData;
  let res: Response;
  try {
    res = await fetch(path, {
      ...rest,
      headers: isForm || body === undefined ? headers : { "content-type": "application/json", ...headers },
      body: body === undefined ? undefined : isForm ? body : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, "Couldn't reach the server. Check your connection and try again.");
  }
  const json = (await res.json().catch(() => null)) as
    | { ok: true; data: T }
    | { ok: false; error: { message: string; details?: unknown } }
    | null;
  if (res.status === 401) {
    toLogin();
    throw new ApiError(401, "Your session has ended. Log in again.");
  }
  if (!json) throw new ApiError(res.status, `Unexpected response from the server (${res.status}).`);
  if (!json.ok) {
    // withHandler turns a ZodError into "Invalid request" with the issues as details.
    const issues = Array.isArray(json.error.details) ? (json.error.details as { path?: (string | number)[]; message?: string }[]) : [];
    const extra = issues.map((i) => [i.path?.join("."), i.message].filter(Boolean).join(": ")).filter(Boolean).join("; ");
    throw new ApiError(res.status, extra ? `${json.error.message}: ${extra}` : json.error.message, json.error.details);
  }
  return json.data;
}

export const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** GET on mount (and whenever `path` changes). `path: null` skips the request. */
export function useApi<T>(path: string | null) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [tick, setTick] = useState(0);
  const key = path === null ? null : `${tick}:${path}`;
  const [settled, setSettled] = useState<string | null>(null);

  useEffect(() => {
    if (path === null) return;
    let live = true;
    api<T>(path)
      .then((d) => {
        if (!live) return;
        setData(d);
        setError(null);
      })
      .catch((e) => live && setError(e instanceof ApiError ? e : new ApiError(0, errorText(e))))
      .finally(() => live && setSettled(`${tick}:${path}`));
    return () => {
      live = false;
    };
  }, [path, tick]);

  const reload = useCallback(() => setTick((t) => t + 1), []);
  useEffect(() => {
    if (!PREVIEW) return;
    window.addEventListener("preview:changed", reload); // officer actions in the preview bar
    return () => window.removeEventListener("preview:changed", reload);
  }, [reload]);
  return { data, error, loading: key !== null && settled !== key, reload, setData };
}
