#!/usr/bin/env node
// claude-md-linter: check a CLAUDE.md for what makes it cost more than it
// earns: length, vague or contradictory rules, duplicates, missing basics,
// and secrets. Runs locally. Same checks as the in-browser linter at
// https://www.vibehub.co/tools/claude-md-linter.

import { existsSync, readFileSync, realpathSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { pathToFileURL } from "node:url";
import { lintClaudeMd } from "./claudeMdLint.js";

const VERSION = "0.1.0";
const WEB_TOOL =
  "https://www.vibehub.co/tools/claude-md-linter?utm_source=npm&utm_medium=cli&utm_campaign=claude-md-linter";

// The memory files Claude Code loads for a project, in the order it reads them.
export const CANDIDATES = ["CLAUDE.md", ".claude/CLAUDE.md", "CLAUDE.local.md"];

const HELP = `claude-md-linter ${VERSION}
Lint CLAUDE.md files: length, vague or contradictory rules, duplicates,
missing sections, and secrets.

Usage
  npx claude-md-linter                 lint CLAUDE.md, .claude/CLAUDE.md, CLAUDE.local.md here
  npx claude-md-linter <file|dir ...>  lint specific files (a dir is searched the same way)
  cat CLAUDE.md | npx claude-md-linter -

Options
      --strict   exit 1 on warnings too (default: errors only)
      --json     print findings as JSON
  -q, --quiet    hide info-level findings
  -h, --help     show this help
  -v, --version  show the version

Exit codes: 0 clean, 1 errors (or warnings with --strict), 2 usage error.

In the browser: ${WEB_TOOL}`;

function fail(message) {
  process.stderr.write(`claude-md-linter: ${message}\n`);
  process.exit(2);
}

function parseArgs(argv) {
  const opts = { paths: [] };
  for (const a of argv) {
    if (a === "-h" || a === "--help") opts.help = true;
    else if (a === "-v" || a === "--version") opts.version = true;
    else if (a === "--strict") opts.strict = true;
    else if (a === "--json") opts.json = true;
    else if (a === "-q" || a === "--quiet") opts.quiet = true;
    else if (a === "-") opts.paths.push("-");
    else if (a.startsWith("-")) fail(`unknown option ${a} (see --help)`);
    else opts.paths.push(a);
  }
  return opts;
}

export function resolveTargets(paths, cwd = process.cwd()) {
  const found = (dir) => CANDIDATES.map((c) => join(dir, c)).filter((p) => existsSync(p));
  if (!paths.length) return found(cwd);
  return paths.flatMap((p) => {
    if (p === "-") return ["-"];
    if (!existsSync(p)) fail(`${p}: no such file`);
    if (!statSync(p).isDirectory()) return [p];
    const inDir = found(p);
    if (!inDir.length) fail(`${p}: no ${CANDIDATES.join(", ")} in this directory`);
    return inDir;
  });
}

const useColor = process.stdout.isTTY && !process.env.NO_COLOR;
const paint = (code, s) => (useColor ? `\x1b[${code}m${s}\x1b[0m` : s);
const SEVERITY = { error: "31", warning: "33", info: "36" };

function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help) return process.stdout.write(`${HELP}\n`);
  if (opts.version) return process.stdout.write(`${VERSION}\n`);
  const targets = resolveTargets(opts.paths);
  if (!targets.length) fail(`no ${CANDIDATES.join(", ")} here (pass a path, or - for stdin)`);

  const results = targets.map((file) => {
    const text = file === "-" ? readFileSync(0, "utf8") : readFileSync(file, "utf8");
    const { findings, stats } = lintClaudeMd(text);
    const name = file === "-" ? "stdin" : relative(process.cwd(), file) || file;
    return {
      file: name,
      stats,
      findings: opts.quiet ? findings.filter((f) => f.severity !== "info") : findings,
    };
  });

  const all = results.flatMap((r) => r.findings);
  const errors = all.filter((f) => f.severity === "error").length;
  const warnings = all.filter((f) => f.severity === "warning").length;

  if (opts.json) {
    process.stdout.write(`${JSON.stringify({ files: results, errors, warnings }, null, 2)}\n`);
  } else {
    for (const r of results) {
      const s = r.stats;
      process.stdout.write(
        `${paint("1", r.file)}  ${s.lines} lines, ~${s.approxTokens} tokens loaded every session\n`
      );
      if (!r.findings.length) process.stdout.write(`  ${paint("32", "✓ no problems")}\n`);
      for (const f of r.findings) {
        const where = f.line ? `${r.file}:${f.line}` : r.file;
        process.stdout.write(
          `  ${paint(SEVERITY[f.severity], f.severity.padEnd(7))} ${paint("2", where)}  ${f.message}\n`
        );
        if (f.excerpt) process.stdout.write(`          ${paint("2", `> ${f.excerpt}`)}\n`);
      }
    }
    process.stdout.write(
      `\n${errors} error${errors === 1 ? "" : "s"}, ${warnings} warning${warnings === 1 ? "" : "s"}\n`
    );
  }
  if (errors || (opts.strict && warnings)) process.exitCode = 1;
}

// Run when executed (directly or through npm's bin symlink), not when imported.
const invoked = process.argv[1] && pathToFileURL(realpathSync(process.argv[1])).href;
if (invoked === import.meta.url) main();
