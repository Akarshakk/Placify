import { AppError, getAuthContext, requireRole, withHandler } from "@/lib/api";
import { rollupXlsx } from "@/lib/exports";

/** rollup.xlsx: per-college aggregates for the caller's university (no student rows). univ_admin only; audited. */
export const GET = withHandler(async (_req: Request, { params }: RouteContext<"/api/university/export/[file]">) => {
  if ((await params).file !== "rollup.xlsx") throw new AppError(404, "Unknown export; rollup.xlsx");
  const ctx = await getAuthContext();
  requireRole(ctx, "univ_admin");
  return new Response(new Uint8Array(await rollupXlsx(ctx)), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="university-rollup-${new Date().toISOString().slice(0, 10)}.xlsx"`,
      "Cache-Control": "no-store",
    },
  });
});
