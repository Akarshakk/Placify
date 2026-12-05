// DEMO_FREEZE=1: only the scripted demo actions (docs/DEMO.md) may write; everything else that writes gets 423.
// Reads (GET/HEAD) are never blocked. Crons stay allowed (they need CRON_SECRET anyway). Reset after a demo: npm run reset:demo.
const ALLOW: [method: string, path: RegExp][] = [
  // student (Rahul): connect + verify sources, consent, skills, mock drive, quizzes, learning path, apply, appeal
  ["POST|PATCH", /^\/api\/students\/me\/sources\/[^/]+(\/(verify|sync|claim|certificates))?$/],
  ["POST", /^\/api\/students\/me\/(sync|identities\/sync|skills\/claim|evidence\/upload|import\/(linkedin|resume))$/],
  ["PUT", /^\/api\/students\/me\/share-consents\/[^/]+$/],
  ["POST", /^\/api\/students\/me\/(mock|quiz)\/.+$/],
  ["POST", /^\/api\/students\/me\/path\/(regenerate|tasks\/[^/]+\/complete)$/],
  ["POST", /^\/api\/students\/me\/(appeals|drives\/[^/]+\/(apply|withdraw))$/],
  // officer: approvals, appeals, risk, market, JD upload, AI shortlist, workshops, attestations, invites
  ["POST", /^\/api\/approvals\/[^/]+\/decide$/],
  ["POST", /^\/api\/officer\/(appeals\/[^/]+\/resolve|risk\/run|market\/scan|jds|workshops|drives\/[^/]+\/propose-shortlist|attestations\/[^/]+)$/],
  ["POST", /^\/api\/officer\/invites\/(send|parse-reply|[^/]+\/apply-reply)$/],
  ["POST", /^\/api\/public\/invites\/[^/]+\/respond$/],
  // recruiter: shortlist proposal, requirements, round feedback
  ["POST", /^\/api\/recruiter\/(drives\/[^/]+\/(shortlist|requirements)|applications\/[^/]+\/feedback)$/],
  // anyone: mark notifications read; crons
  ["PATCH", /^\/api\/me\/notifications\/[^/]+$/],
  ["GET|POST", /^\/api\/cron\/[^/]+$/],
];

/** True when DEMO_FREEZE should refuse this request. */
export function frozen(method: string, path: string): boolean {
  if (method === "GET" || method === "HEAD" || method === "OPTIONS") return false;
  return !ALLOW.some(([m, re]) => m.split("|").includes(method) && re.test(path));
}
