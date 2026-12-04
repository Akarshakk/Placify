import { afterEach, describe, expect, it, vi } from "vitest";
import { resilientFetch } from "@/lib/supabase/fetch";

const ok = () => new Response("{}", { status: 200 });
afterEach(() => vi.unstubAllGlobals());

describe("resilientFetch", () => {
  it("retries GET on 503 and network errors, then succeeds", async () => {
    const f = vi.fn().mockResolvedValueOnce(new Response("", { status: 503 })).mockRejectedValueOnce(new TypeError("fetch failed")).mockResolvedValue(ok());
    vi.stubGlobal("fetch", f);
    expect((await resilientFetch("https://x.supabase.co/rest/v1/skills")).status).toBe(200);
    expect(f).toHaveBeenCalledTimes(3);
  });
  it("gives up after 3 retries", async () => {
    const f = vi.fn().mockResolvedValue(new Response("", { status: 504 }));
    vi.stubGlobal("fetch", f);
    expect((await resilientFetch("https://x.supabase.co/rest/v1/skills")).status).toBe(504);
    expect(f).toHaveBeenCalledTimes(4);
  });
  it("never retries a plain insert or a write RPC", async () => {
    const f = vi.fn().mockResolvedValue(new Response("", { status: 503 }));
    vi.stubGlobal("fetch", f);
    await resilientFetch("https://x.supabase.co/rest/v1/evidence", { method: "POST" });
    await resilientFetch("https://x.supabase.co/rest/v1/rpc/log_audit", { method: "POST" });
    expect(f).toHaveBeenCalledTimes(2);
  });
  it("retries upserts and read RPCs", async () => {
    const f = vi.fn().mockRejectedValueOnce(new TypeError("fetch failed")).mockResolvedValue(ok());
    vi.stubGlobal("fetch", f);
    await resilientFetch("https://x.supabase.co/rest/v1/sources", { method: "POST", headers: { Prefer: "resolution=merge-duplicates,return=minimal" } });
    expect(f).toHaveBeenCalledTimes(2);
    f.mockClear().mockRejectedValueOnce(new TypeError("fetch failed")).mockResolvedValue(ok());
    await resilientFetch("https://x.supabase.co/rest/v1/rpc/verify_audit_chain", { method: "POST" });
    expect(f).toHaveBeenCalledTimes(2);
  });
});
