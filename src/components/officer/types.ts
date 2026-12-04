// Response shapes of the officer API routes, copied from what each route.ts returns.

// GET /api/officer/overview
export type Overview = {
  college: { name: string; code: string } | null;
  scope: { dept: string | null };
  finalBatch: number;
  counts: {
    students: number | null;
    currentStudents: number | null;
    verifiedSkills: number | null;
    pendingApprovals: number | null;
    pendingAppeals: number | null;
    upcomingDrives: number | null;
  };
};

export type Funnel = { eligible: number; applied: number; shortlisted: number; offers: number };

// GET /api/officer/drives
export type DriveRow = {
  id: string;
  title: string;
  status: string | null;
  drive_date: string | null;
  created_at: string;
  active_rule_id: string | null;
  companies: { id: string; name: string } | null;
  jds: { role: string | null; ctc_lpa: number | null } | null;
  counts: Funnel;
};

// Eligibility rule grammar (src/lib/engines/eligibility.ts)
export type FieldClause = { field: string; op: string; value: number | string | (number | string)[] };
export type SkillClause = { skill: string; state: "verified"; minConfidence?: number };
export type RoleMatchClause = { roleMatch: { jdId?: string; role?: string; minScore: number } };
export type Clause = FieldClause | SkillClause | RoleMatchClause;
export type Rule = { all?: (Clause | Rule)[]; any?: (Clause | Rule)[] };
export type RuleVersion = { id: string; version: number; rule: Rule; created_at: string; created_by: string | null; active: boolean };

export type Applicant = {
  application_id: string;
  student_id: string;
  student: { full_name: string; roll_no: string | null; branch: string | null; batch: number | null; cgpa: number | null } | null;
  stage: string;
  applied_at: string;
  match: { score: number; explanation: string; missing: string[]; unproven: string[] } | null;
  eligibility: { eligible: boolean; rule_version: number; reasons: string[] } | null;
  offer: { application_id: string; ctc_lpa: number | null; accepted: boolean | null } | null;
};

// GET /api/officer/drives/:id
export type DriveDetail = {
  id: string;
  title: string;
  status: string | null;
  drive_date: string | null;
  rounds: { name: string; type?: string; date?: string }[] | null;
  created_at: string;
  active_rule_id: string | null;
  companies: { id: string; name: string; sector: string | null } | null;
  jds: { id: string; role: string | null; ctc_lpa: number | null } | null;
  rule_versions: RuleVersion[];
  counts: Funnel;
  applicants: Applicant[];
};

// POST /api/officer/drives/:id/evaluate
export type Evaluation = {
  ruleVersion: number;
  evaluated: number;
  eligible: number;
  ineligible: number;
  overridesKept: number;
  previousVersion: number | null;
  gained: { student_id: string; name: string | null }[];
  lost: { student_id: string; name: string | null }[];
};

// GET /api/approvals
export type Approval = {
  id: string;
  type: "shortlist" | "risk_flag" | "fairness_review" | "eligibility_override" | "slot_allocation" | string;
  payload: Record<string, unknown>;
  proposed_by: string;
  status: string;
  decided_by: string | null;
  decided_at: string | null;
  note: string | null;
  created_at: string;
};

// GET /api/officer/appeals
export type AppealRow = {
  id: string;
  status: "pending" | "approved" | "rejected";
  reason: string | null;
  comment: string | null;
  created_at: string;
  resolved_at: string | null;
  students: { id: string; full_name: string; roll_no: string | null; branch: string | null; batch: number | null; cgpa: number | null } | null;
  decision: { id: string; driveId: string; drive: string | null; ruleVersion: number; reasons: string[] };
};

// GET /api/officer/students
export type StudentRow = {
  id: string;
  full_name: string;
  roll_no: string | null;
  branch: string | null;
  batch: number | null;
  cgpa: number | null;
  active_backlogs: number | null;
  outcome: string | null;
  ctc_lpa: number | null;
  target_role: string | null;
  academics_verified: boolean | null;
  mentor_id: string | null;
};
export type StudentPage = { items: StudentRow[]; page: number; page_size: number; total: number; pages: number };

// GET /api/officer/attestations
export type Attestation = {
  id: string;
  student_id: string;
  title: string;
  status: string;
  observed_at: string | null;
  meta: { claimed_skills?: string[]; storagePath?: string } | null;
  attested_at: string | null;
  students: { full_name: string; roll_no: string | null; branch: string | null; batch: number | null } | null;
  fileUrl: string | null;
};

// GET /api/officer/companies
export type Company = { id: string; name: string; sector: string | null };
