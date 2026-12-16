# Masjid Connect

A volunteer-run map of lecture (kajian) schedules. Full design: `docs/design-summary.md`.

## Development

Commands, package layout and the shared local Postgres are in `README.md`. Run `pnpm check` (lint, format, typecheck, test) before committing. New procedures get seam 1 tests through `useSeam1()` in `packages/api/test/support/seam1.ts`.

## Agent skills

### Issue tracker

Issues and specs live in GitHub Issues (`mamlzy/masjid-connect`), managed with the `gh` CLI. See `docs/agents/issue-tracker.md`.

### Triage labels

Default vocabulary: `needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: one `GLOSSARY.md` + `docs/adr/` at the repo root. See `docs/agents/domain.md`.
