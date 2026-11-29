# claude-md-linter

Lint your **CLAUDE.md**, the memory file Claude Code loads into context at the
start of every session. It flags what makes the file cost more than it earns:

- **Length.** Over 200 lines is a warning, over 500 an error. Every line is
  sent on every session, and long files make each rule easier to miss.
- **Vague rules.** "Write clean code", "follow best practices", "handle errors
  properly": nothing Claude can act on.
- **Contradictions.** `npm` on one line and `pnpm` on another, tabs vs spaces,
  "always X" and "never X".
- **Duplicates.** The same rule twice, which drifts when one copy is edited.
- **Missing basics.** Nothing about build/test commands, code style, or
  project layout: what Claude otherwise rediscovers each session.
- **Secrets.** API keys, tokens, and passwords in a file that is usually
  committed and sent to the model every time.

```sh
npx claude-md-linter                 # CLAUDE.md, .claude/CLAUDE.md, CLAUDE.local.md here
npx claude-md-linter path/to/CLAUDE.md packages/api
npx claude-md-linter --strict        # fail on warnings too (CI)
```

```
CLAUDE.md  18 lines, ~102 tokens loaded every session
  error   CLAUDE.md:17  Password in a connection string found. …
  warning CLAUDE.md:7   Conflicting package manager: the file says to use npm (line 6) and pnpm (line 7). …
  warning CLAUDE.md:12  Line 10 says always and line 12 says never to "commit after each task". …

1 error, 6 warnings
```

Local, zero dependencies, nothing uploaded. The same checks run in the browser
at the [CLAUDE.md linter](https://www.vibehub.co/tools/claude-md-linter?utm_source=readme&utm_medium=npm&utm_campaign=claude-md-linter).

## Options

```
    --strict   exit 1 on warnings too (default: errors only)
    --json     print findings as JSON
-q, --quiet    hide info-level findings
```

Exit codes: `0` clean, `1` errors (or warnings with `--strict`), `2` usage error.

## In CI

```yaml
# .github/workflows/claude-md.yml
on: [pull_request]
jobs:
  lint:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - run: npx --yes claude-md-linter --strict
```

## How the checks work

Every check is a heuristic that errs toward silence: a false "contradiction"
teaches people to ignore the report. Prose inside fenced code blocks is skipped
for the rule checks (it's commands and examples) but still scanned for
secrets. Emails and absolute paths are normal in a CLAUDE.md and aren't
flagged.

## Related

- [claude-code-redact](https://www.npmjs.com/package/claude-code-redact): strip
  API keys and personal data from Claude Code session transcripts before
  sharing them.
- [Claude Code transcript viewer](https://www.vibehub.co/tools/claude-code-transcript-viewer?utm_source=readme&utm_medium=npm&utm_campaign=claude-md-linter):
  open a session `.jsonl` in the browser.
- [VibeHub](https://www.vibehub.co/?utm_source=readme&utm_medium=npm&utm_campaign=claude-md-linter):
  keep each Claude Code session with the git commit it produced.

MIT © AW3 Technology, Inc. The checks live in the VibeHub app
(`src/lib/claudeMdLint.js`) and are copied here on release; issues and PRs are
welcome on this repo.
