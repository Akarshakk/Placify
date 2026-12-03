// Append an entry to the hash-chained audit log (via log_audit, service role).
// Use for actions DB triggers don't already capture: logins, consent changes, profile views, exports, decisions…
import type { AuthContext } from "@/lib/api";
import { createAdminClient } from "@/lib/supabase/admin";

export type AuditEntry = {
  collegeId: string | null;
  actorId: string | null;
  actorType: "user" | "agent" | "system";
  action: string;
  entity: string;
  entityId?: string | null;
  payload?: unknown;
};

/** Returns the audit_log id. Throws if the write fails: an unaudited state change is a bug. */
export async function audit(e: AuditEntry): Promise<number> {
  const { data, error } = await createAdminClient().rpc("log_audit", {
    p_college: e.collegeId,
    p_actor: e.actorId,
    p_actor_type: e.actorType,
    p_action: e.action,
    p_entity: e.entity,
    p_entity_id: e.entityId ?? null,
    p_payload: e.payload ?? null,
  });
  if (error) throw new Error(`audit(${e.action}) failed: ${error.message}`);
  return data as number;
}

/** Audit an action taken by the signed-in user. */
export const auditUser = (ctx: AuthContext, action: string, entity: string, entityId: string | null, payload?: unknown) =>
  audit({ collegeId: ctx.collegeId, actorId: ctx.userId, actorType: "user", action, entity, entityId, payload });
