import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Secrets stay on the server: no .tsx (where client components live) may import the service-role client or the LLM module,
  // or read the service-role / Gemini keys. Route handlers and src/lib (.ts) are server-only and unaffected.
  {
    files: ["src/**/*.tsx"],
    rules: {
      "no-restricted-imports": ["error", { paths: [
        { name: "@/lib/supabase/admin", message: "Service-role client is server-only: call an API route instead." },
        { name: "@/lib/llm", message: "Gemini calls are server-only: call an API route instead." },
      ] }],
      "no-restricted-syntax": ["error", { selector: "MemberExpression[object.object.name='process'][property.name=/^(SUPABASE_SERVICE_ROLE_KEY|GEMINI_API_KEY|CRON_SECRET|RESEND_API_KEY|SMTP_PASS)$/]",
        message: "Server secret read in a .tsx file." }],
    },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
  ]),
]);

export default eslintConfig;
