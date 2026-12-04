import { ok, withHandler } from "@/lib/api";
import { getRecruiterContext, recruiterDrives } from "@/lib/recruiter";

/** Drives the placement cell gave me access to, with college name and applicant count. */
export const GET = withHandler(async () => ok(await recruiterDrives(await getRecruiterContext())));
