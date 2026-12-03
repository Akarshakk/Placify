export const ROLES = [
  "univ_admin",
  "college_admin",
  "dept_coord",
  "officer",
  "student",
  "recruiter",
] as const;

export type Role = (typeof ROLES)[number];

export const isRole = (v: unknown): v is Role =>
  typeof v === "string" && (ROLES as readonly string[]).includes(v);
