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

/** Branch codes accepted on student profiles (and in eligibility rules). */
export const BRANCHES = ["CSE", "IT", "DS", "AIML", "EXTC", "EEE", "MECH", "CIVIL", "CHEM"] as const;
export type Branch = (typeof BRANCHES)[number];
