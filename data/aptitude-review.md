# Aptitude review — 2026-12-03

## The bug
`data/aptitude-disagreements.json` did not contain 50 wrong answers. It had **33 entries, none of them disagreements**:
every one was a Gemini API failure: 31 × `429` (free tier: 15 requests/min) and 2 × `503` (model overloaded).
The other 17 questions had agreed with the bank.

The index-vs-text comparison, 0/1-based indexing, option order and response parsing were all already correct.
The script asked for `{ working, answerIndex: 0–3 }` and compared index to index. The real causes:

1. `scripts/validate-aptitude.ts` ran 5 requests in parallel (well over 15/min) and wrote API errors into the
   disagreements file, so "couldn't check" looked the same as "wrong answer".
2. `src/lib/llm.ts` had no retry for transient `429`/`503`, so a rate limit failed straight away (this affected every caller).

### Fixes
- `src/lib/llm.ts`: `callModel()` retries `429`/`503` up to 3 times, waiting as long as the server's "retry in Ns" hint says (capped at 60 s),
  otherwise backing off exponentially (2 s, 4 s, 8 s). Used by `generateJSON*` and `generateText`.
- `scripts/validate-aptitude.ts`: sequential, uncached calls paced to ≤ 14/min; API failures are listed separately
  and make the run exit 1 instead of appearing as disagreements; each disagreement now shows both answers as text.

## Re-run result
50/50 quant questions checked → **1 disagreement**: `apt-q-036`.

## Questions reviewed by hand

| ID | Stored | Gemini | Verdict | Change |
|---|---|---|---|---|
| apt-q-036 | 7:5 | 5:7 | **Stored answer correct** | Explanation clarified; `answerIndex` unchanged |

**apt-q-036**: "In what ratio must rice costing ₹30/kg be mixed with rice costing ₹42/kg to get a mixture worth ₹35/kg?"
Let x kg of ₹30 rice and y kg of ₹42 rice: 30x + 42y = 35(x + y) ⇒ 5x = 7y ⇒ x : y = **7 : 5**.
Check: (7 × 30 + 5 × 42)/12 = ₹35/kg; the option 5:7 gives ₹37/kg. Gemini worked out dearer : cheaper (5 : 7) and then labelled it
cheaper : dearer. The question gives the order explicitly, so it is not ambiguous. The explanation now names the order and
includes the check.

No `answerIndex` values were changed and no questions were rewritten.
