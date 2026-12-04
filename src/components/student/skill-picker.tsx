"use client";
import { useState } from "react";
import { Close } from "@/components/icons";
import { CATEGORY_LABEL, SKILLS } from "./labels";
import { ui } from "./ui";
import s from "./skill-picker.module.css";

/** Search the backend's skill taxonomy (data/skills.json) and collect slugs. */
export default function SkillPicker({ id, value, onChange, exclude }: { id: string; value: string[]; onChange: (v: string[]) => void; exclude?: Set<string> }) {
  const [text, setText] = useState("");
  const term = text.trim().toLowerCase();
  const matches = term
    ? SKILLS.filter((k) => !exclude?.has(k.slug) && !value.includes(k.slug) && (k.name.toLowerCase().includes(term) || k.slug.includes(term))).slice(0, 8)
    : [];
  return (
    <div className={s.wrap}>
      <input id={id} className={ui.input} value={text} onChange={(e) => setText(e.target.value)} placeholder="Search skills, e.g. Docker" autoComplete="off" />
      {matches.length > 0 && (
        <ul className={s.matches}>
          {matches.map((k) => (
            <li key={k.slug}>
              <button
                type="button"
                onClick={() => {
                  onChange([...value, k.slug]);
                  setText("");
                }}
              >
                {k.name}
                <span>{CATEGORY_LABEL[k.category] ?? k.category}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {term && matches.length === 0 && <p className={ui.hint}>No skill on the list matches “{text.trim()}”.</p>}
      {value.length > 0 && (
        <ul className={s.picked} aria-label="Selected skills">
          {value.map((slug) => (
            <li key={slug}>
              {SKILLS.find((k) => k.slug === slug)?.name ?? slug}
              <button type="button" aria-label="Remove" onClick={() => onChange(value.filter((x) => x !== slug))}>
                <Close size={14} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
