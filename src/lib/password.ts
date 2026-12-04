// Password rules for new accounts, shared by the sign-up form (live checklist) and the API (enforcement).
export const PASSWORD_RULES = [
  { id: "length", label: "At least 8 characters", test: (p: string) => p.length >= 8 },
  { id: "upper", label: "One uppercase letter", test: (p: string) => /[A-Z]/.test(p) },
  { id: "lower", label: "One lowercase letter", test: (p: string) => /[a-z]/.test(p) },
  { id: "number", label: "One number", test: (p: string) => /\d/.test(p) },
  { id: "special", label: "One special character", test: (p: string) => /[^A-Za-z0-9\s]/.test(p) },
] as const;

/** Labels of the rules the password doesn't meet yet (empty = valid). */
export const passwordProblems = (p: string) => PASSWORD_RULES.filter((r) => !r.test(p)).map((r) => r.label);
