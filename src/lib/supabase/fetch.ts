// fetch for every Supabase client: 8 s timeout per attempt, up to 3 retries with jittered backoff on network errors,
// timeouts and 502/503/504, but only for requests that are safe to repeat:
// GET/HEAD, PostgREST upserts (merge-duplicates), and read-only RPCs. Other writes get one attempt with no timeout.

const TIMEOUT_MS = 8_000;
const RETRIES = 3;
const RETRY_STATUS = new Set([502, 503, 504]);
const READ_RPCS = new Set(["verify_audit_chain"]);

function idempotent(method: string, url: string, headers: Headers) {
  if (method === "GET" || method === "HEAD") return true;
  if (method !== "POST") return false;
  const rpc = /\/rest\/v1\/rpc\/([a-z_]+)/.exec(url)?.[1];
  if (rpc) return READ_RPCS.has(rpc);
  return url.includes("/rest/v1/") && /resolution=merge-duplicates/.test(headers.get("prefer") ?? "");
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function resilientFetch(input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> {
  const req = input instanceof Request ? input : null;
  const url = req?.url ?? String(input);
  const method = (init.method ?? req?.method ?? "GET").toUpperCase();
  const headers = new Headers(init.headers ?? req?.headers);
  if (!idempotent(method, url, headers)) return fetch(input, init);

  for (let attempt = 0; ; attempt++) {
    const signals = [AbortSignal.timeout(TIMEOUT_MS), ...(init.signal ? [init.signal] : [])];
    try {
      const res = await fetch(input, { ...init, signal: AbortSignal.any(signals) });
      if (!RETRY_STATUS.has(res.status) || attempt >= RETRIES) return res;
    } catch (e) {
      if (init.signal?.aborted || attempt >= RETRIES) throw e; // the caller aborted, or out of retries
    }
    await sleep(250 * 2 ** attempt * (0.5 + Math.random())); // ~250 ms, 500 ms, 1 s, jittered
  }
}
