// GENERATED from src/lib in the VibeHub app repo by scripts/sync-tools-cli.mjs.
// Edit the source there, not this copy.

// Lints a CLAUDE.md file for /tools/claude-md-linter. Pure and runs in the
// browser: the text never leaves the visitor's machine.
//
// Claude Code loads CLAUDE.md into context at the start of every session, so
// the checks are about what makes a file cost more than it earns: length,
// rules too vague to act on, rules that contradict each other, duplicates,
// missing basics (commands, style, layout), and secrets that should never be
// in a file that is usually committed.
//
// Every check is a heuristic and errs toward silence: a false "contradiction"
// teaches people to ignore the report. Prose inside fenced code blocks is
// skipped for the rule checks (it is commands and examples, not rules) but
// still scanned for secrets.
//
// Severities: error (fix before committing), warning (likely costing you),
// info (worth a look).

import { DEFAULT_RULE_IDS, findSecrets } from "./redact.js";

// Line counts past which the file is flagged. Heuristic, not a hard limit.
export const LENGTH_WARN_LINES = 200;
export const LENGTH_ERROR_LINES = 500;

// Secrets only: emails and home-directory paths are normal in a CLAUDE.md
// (git authors, absolute paths to a checkout).
const SECRET_RULES = DEFAULT_RULE_IDS.filter((id) => id !== "email" && id !== "home_path");

// Phrases that sound like rules but give Claude nothing concrete to do. Each
// is matched on word boundaries, case-insensitively.
const VAGUE = [
  "clean code",
  "best practices",
  "good code",
  "high quality code",
  "high-quality code",
  "be careful",
  "as needed",
  "as appropriate",
  "if appropriate",
  "when appropriate",
  "when necessary",
  "where necessary",
  "if necessary",
  "properly",
  "make it good",
  "be smart",
  "use common sense",
  "follow conventions",
  "follow the conventions",
  "keep it simple",
];
const VAGUE_RE = new RegExp(`\\b(?:${VAGUE.join("|")})\\b`, "i");

// Mutually exclusive choices. A file that says "use X" for two options of the
// same group is contradicting itself. Only affirmative lines count: "use pnpm,
// not npm" names both but picks one.
const CHOICES = [
  {
    topic: "package manager",
    options: { npm: /\bnpm\b/i, pnpm: /\bpnpm\b/i, yarn: /\byarn\b/i, bun: /\bbun\b/i },
  },
  {
    topic: "indentation",
    // "spaces around operators" is not an indentation rule.
    context: /\bindent/i,
    options: { tabs: /\btabs\b/i, spaces: /\b\d[- ]?spaces?\b|\bspaces\b/i },
  },
  {
    topic: "string quotes",
    options: { single: /\bsingle[- ]quotes?\b/i, double: /\bdouble[- ]quotes?\b/i },
  },
];
const AFFIRMATIVE = /\b(?:use|prefer|always use)\b/i;
const NEGATION =
  /\b(?:not|never|don'?t|do not|avoid|instead of|rather than|no longer|except|unless)\b/i;

const ALWAYS_RE = /\b(?:always|must)\s+([a-z][\w .,'`/-]{2,80})/i;
const NEVER_RE = /\b(?:never|must not|don'?t|do not)\s+([a-z][\w .,'`/-]{2,80})/i;
const STOP = new Set(["a", "an", "the", "any", "your", "our", "all", "to"]);

// First four significant words of a rule, so "always run the tests before
// committing" and "never run tests before committing." compare equal.
function ruleKey(phrase) {
  return phrase
    .toLowerCase()
    .replace(/[^a-z0-9 -]/g, " ")
    .split(/\s+/)
    .filter((w) => w && !STOP.has(w))
    .slice(0, 4)
    .join(" ");
}

// Commands, code style, and project layout: what Claude otherwise has to
// rediscover every session. Matched against headings and body text.
const SECTIONS = [
  {
    id: "commands",
    label: "build, test, or lint commands",
    re: /\b(?:commands?|scripts?|npm (?:run|test)|pnpm |yarn |bun (?:run|test)|make |cargo |go test|pytest|gradle|mvn |dotnet )/i,
  },
  {
    id: "style",
    label: "code style or conventions",
    re: /\b(?:style|conventions?|naming|formatting|formatter|indent(?:ation)?|prettier|eslint|lint(?:er|ing)?)\b/i,
  },
  {
    id: "structure",
    label: "project structure or architecture",
    re: /\b(?:structure|architecture|layout|directories|directory|folders?|overview|modules?)\b/i,
  },
];

const clip = (s, n = 120) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

// Splits the file into lines tagged with whether they sit in a fenced block.
function scanLines(text) {
  const out = [];
  let fence = null;
  text.split(/\r?\n/).forEach((raw, i) => {
    const m = /^\s*(```+|~~~+)/.exec(raw);
    if (m) {
      if (!fence) fence = m[1][0];
      else if (m[1][0] === fence) fence = null;
      out.push({ n: i + 1, text: raw, code: true });
      return;
    }
    out.push({ n: i + 1, text: raw, code: Boolean(fence) });
  });
  return out;
}

export function lintClaudeMd(input) {
  const text = String(input ?? "").replace(/^﻿/, "");
  const findings = [];
  const add = (f) => findings.push(f);
  const lines = scanLines(text);
  const nonEmpty = lines.filter((l) => l.text.trim());
  const words = text.split(/\s+/).filter(Boolean).length;
  const stats = {
    lines: text ? lines.length : 0,
    words,
    // Rough: about four characters per token for English prose and code.
    approxTokens: Math.ceil(text.length / 4),
    headings: lines.filter((l) => !l.code && /^#{1,6}\s/.test(l.text)).length,
  };

  if (!nonEmpty.length) {
    add({
      id: "empty",
      severity: "error",
      message: "The file is empty, so Claude gets no project instructions from it.",
    });
    return { findings, stats };
  }

  // --- secrets (whole file, code blocks included) ---
  for (const l of lines) {
    for (const s of findSecrets(l.text, SECRET_RULES, { limit: 20, context: 0 })) {
      add({
        id: "secret",
        severity: "error",
        line: l.n,
        message: `${s.label} found. CLAUDE.md is usually committed and is sent to the model every session; move the value to an environment variable or a secrets manager, and rotate it.`,
        excerpt: s.masked,
      });
    }
  }

  // --- length ---
  if (stats.lines > LENGTH_ERROR_LINES)
    add({
      id: "length",
      severity: "error",
      message: `${stats.lines} lines. The whole file is loaded into context every session; at this size individual rules are easy to miss. Cut what Claude would do anyway, and move rarely needed detail into separate docs it can read on demand.`,
    });
  else if (stats.lines > LENGTH_WARN_LINES)
    add({
      id: "length",
      severity: "warning",
      message: `${stats.lines} lines. Long files cost tokens every session and make each rule easier to miss. For each line, ask whether Claude would get something wrong without it.`,
    });

  // --- structure ---
  if (!stats.headings && nonEmpty.length > 15)
    add({
      id: "no-headings",
      severity: "info",
      message:
        "No Markdown headings. Grouping rules under headings makes them easier to scan and maintain.",
    });

  const prose = lines.filter((l) => !l.code && l.text.trim());
  for (const s of SECTIONS) {
    if (!s.re.test(text))
      add({
        id: `missing-${s.id}`,
        severity: "info",
        message: `Nothing about ${s.label}. These are what Claude otherwise has to rediscover each session.`,
      });
  }

  // --- vague rules ---
  for (const l of prose) {
    if (/^#{1,6}\s/.test(l.text)) continue;
    const m = VAGUE_RE.exec(l.text);
    if (m)
      add({
        id: "vague",
        severity: "warning",
        line: l.n,
        message: `"${m[0]}" is too vague to act on. Say exactly what to do, e.g. "use 2-space indentation" rather than "format code properly".`,
        excerpt: clip(l.text.trim()),
      });
  }

  // --- duplicates ---
  const seen = new Map();
  for (const l of prose) {
    const key = l.text
      .trim()
      .replace(/^[-*+]\s+|^\d+[.)]\s+/, "")
      .toLowerCase();
    if (key.length < 12 || /^#{1,6}\s/.test(l.text)) continue;
    if (seen.has(key))
      add({
        id: "duplicate",
        severity: "warning",
        line: l.n,
        message: `Same rule as line ${seen.get(key)}. Repeats cost tokens and drift apart when one copy is edited.`,
        excerpt: clip(l.text.trim()),
      });
    else seen.set(key, l.n);
  }

  // --- contradictions: exclusive choices ---
  for (const group of CHOICES) {
    const picked = new Map();
    for (const l of prose) {
      if (!AFFIRMATIVE.test(l.text) || NEGATION.test(l.text)) continue;
      if (group.context && !group.context.test(l.text)) continue;
      const hits = Object.entries(group.options).filter(([, re]) => re.test(l.text));
      // A line naming two options ("npm or pnpm") isn't a pick.
      if (hits.length !== 1) continue;
      const [name] = hits[0];
      if (!picked.has(name)) picked.set(name, l.n);
    }
    if (picked.size > 1) {
      const where = [...picked].map(([name, n]) => `${name} (line ${n})`).join(" and ");
      add({
        id: "contradiction",
        severity: "warning",
        line: [...picked.values()][1],
        message: `Conflicting ${group.topic}: the file says to use ${where}. Pick one, or say when each applies.`,
      });
    }
  }

  // --- contradictions: always X / never X ---
  const always = new Map();
  const never = new Map();
  for (const l of prose) {
    const neg = NEVER_RE.exec(l.text);
    if (neg) {
      const k = ruleKey(neg[1]);
      if (k.split(" ").length >= 2 && !never.has(k)) never.set(k, l.n);
      continue;
    }
    const pos = ALWAYS_RE.exec(l.text);
    if (pos) {
      const k = ruleKey(pos[1]);
      if (k.split(" ").length >= 2 && !always.has(k)) always.set(k, l.n);
    }
  }
  for (const [k, n] of always) {
    if (!never.has(k)) continue;
    add({
      id: "contradiction",
      severity: "warning",
      line: Math.max(n, never.get(k)),
      message: `Line ${n} says always and line ${never.get(k)} says never to "${k}". Claude can only follow one.`,
    });
  }

  const order = { error: 0, warning: 1, info: 2 };
  findings.sort((a, b) => order[a.severity] - order[b.severity] || (a.line ?? 0) - (b.line ?? 0));
  return { findings, stats };
}
