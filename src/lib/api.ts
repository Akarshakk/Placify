import { NextResponse } from "next/server";
import { ZodError, type z } from "zod";
import { createUserClient } from "@/lib/supabase/server";
import { isRole, type Role } from "@/types/roles";

export class AppError extends Error {
  constructor(
    public status: number,
    message: string,
    public details?: unknown,
  ) {
    super(message);
  }
}

export type ApiBody<T = unknown> = {
  ok: boolean;
  data?: T;
  error?: { message: string; details?: unknown };
};

export const ok = <T>(data: T, status = 200) =>
  NextResponse.json<ApiBody<T>>({ ok: true, data }, { status });

export const fail = (message: string, status: number, details?: unknown) =>
  NextResponse.json<ApiBody>({ ok: false, error: { message, details } }, { status });

/** Wraps a route handler: ZodError → 400, AppError → its status, anything else → 500. */
export function withHandler<A extends unknown[]>(
  handler: (...args: A) => Promise<Response>,
) {
  return async (...args: A): Promise<Response> => {
    try {
      return await handler(...args);
    } catch (err) {
      if (err instanceof ZodError) return fail("Invalid request", 400, err.issues);
      if (err instanceof AppError) return fail(err.message, err.status, err.details);
      console.error("[api] unhandled error", err);
      return fail("Internal server error", 500);
    }
  };
}

export async function parseBody<S extends z.ZodType>(req: Request, schema: S): Promise<z.infer<S>> {
  let json: unknown;
  try {
    json = await req.json();
  } catch {
    throw new AppError(400, "Request body must be valid JSON");
  }
  return schema.parse(json); // ZodError → 400 via withHandler
}

export type AuthContext = {
  userId: string;
  role: Role;
  collegeId: string | null;
  universityId: string | null;
};

export async function getAuthContext(): Promise<AuthContext> {
  const supabase = await createUserClient();
  const { data, error } = await supabase.auth.getUser(); // validates the JWT with Supabase
  if (error || !data.user) throw new AppError(401, "Not authenticated");

  const meta = data.user.app_metadata ?? {};
  if (!isRole(meta.role)) throw new AppError(403, "No role assigned to this account");

  return {
    userId: data.user.id,
    role: meta.role,
    collegeId: typeof meta.college_id === "string" ? meta.college_id : null,
    universityId: typeof meta.university_id === "string" ? meta.university_id : null,
  };
}

export function requireRole(ctx: AuthContext, ...roles: Role[]): void {
  if (!roles.includes(ctx.role)) throw new AppError(403, "Forbidden for role " + ctx.role);
}
