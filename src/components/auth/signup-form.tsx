"use client";
// The backend has no self sign-up yet: accounts (with their role and college) are created by the seed script,
// because role and college live in app_metadata, which only the service role can write. This form validates and explains.
import Link from "next/link";
import { useState } from "react";
import s from "./auth.module.css";

// The two seeded demo colleges (scripts/seed.ts); there is no public colleges endpoint.
const COLLEGES = [
  { id: "sie", name: "Sanghvi Institute of Engineering" },
  { id: "wit", name: "Western Institute of Technology" },
];

type Fields = "full_name" | "college_id" | "email" | "password";
type Errors = Partial<Record<Fields, string>>;

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function validate(f: Record<Fields, string>): Errors {
  const e: Errors = {};
  if (f.full_name.trim().length < 2) e.full_name = "Enter your full name";
  if (!f.college_id) e.college_id = "Choose your college from the list";
  if (!EMAIL.test(f.email.trim())) e.email = "Enter a valid email address";
  if (f.password.length < 8) e.password = "Use at least 8 characters";
  return e;
}

export default function SignupForm() {
  const [form, setForm] = useState<Record<Fields, string>>({ full_name: "", college_id: "", email: "", password: "" });
  const [errors, setErrors] = useState<Errors>({});
  const [notice, setNotice] = useState<string | null>(null);

  const set = (k: Fields) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    const found = validate(form);
    setErrors(found);
    setNotice(Object.keys(found).length ? null : "Self sign-up isn't available in this build yet. Log in with a demo student account instead.");
  }

  return (
    <>
      <h1 className={s.title}>Create your student account</h1>
      <p className={s.lede}>Your profile fills itself from the work you link. No PDF resume needed.</p>

      <form className={s.form} onSubmit={onSubmit} noValidate>
        {Object.keys(errors).length > 0 && (
          <p className={s.error} role="alert">
            Check the highlighted fields.
          </p>
        )}
        {notice && (
          <p className={s.info} role="status">
            {notice} <Link href="/login">Go to log in</Link>
          </p>
        )}

        <Field id="full_name" label="Full name" error={errors.full_name}>
          <input id="full_name" className={s.input} autoComplete="name" required value={form.full_name}
            onChange={set("full_name")} aria-invalid={!!errors.full_name} />
        </Field>

        <Field id="college_id" label="College" error={errors.college_id}>
          <select id="college_id" className={s.input} required value={form.college_id} onChange={set("college_id")}
            aria-invalid={!!errors.college_id}>
            <option value="">Select your college</option>
            {COLLEGES.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </Field>

        <Field id="email" label="College email" error={errors.email}>
          <input id="email" className={s.input} type="email" autoComplete="email" required value={form.email}
            onChange={set("email")} aria-invalid={!!errors.email} />
        </Field>

        <Field id="password" label="Password" hint="At least 8 characters." error={errors.password}>
          <input id="password" className={s.input} type="password" autoComplete="new-password" required minLength={8}
            value={form.password} onChange={set("password")} aria-invalid={!!errors.password} />
        </Field>

        <button className={s.submit} type="submit">
          Create account
        </button>
        <p className={s.fine}>
          We only read sources you choose to connect, and you can withdraw consent at any time. Officers and
          recruiters get their accounts from the placement cell.
        </p>
      </form>

      <p className={s.switch}>
        Already have an account? <Link href="/login">Log in</Link>
      </p>
    </>
  );
}

function Field({ id, label, hint, error, children }: {
  id: string; label: string; hint?: string; error?: string; children: React.ReactNode;
}) {
  return (
    <div className={s.field}>
      <label className={s.label} htmlFor={id}>
        {label}
      </label>
      {children}
      {error ? <span className={s.fieldError}>{error}</span> : hint ? <span className={s.hint}>{hint}</span> : null}
    </div>
  );
}
