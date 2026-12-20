# AGENTS.md

GitHub Action (TypeScript, Node 24) that uploads a built Jekyll site to the
Primer Spec Preview service, then records a GitHub deployment and a sticky PR
comment. See README.md for user-facing docs.

## Layout

- `src/main.ts`: entry point. Branches on event: PR -> upload + deployment +
  comment; `closed` -> deactivate deployments; non-PR events (schedule,
  dispatch) -> expiry cleanup only.
- `src/deployment.ts`: create deployment (`pr-preview-<basename>`
  environment) and deactivate deployments.
- `src/cleanupExpired.ts`: marks `pr-preview-*` deployments inactive when
  their latest `success` status is older than `cleanup_max_age_days`.
- `src/createOrUpdateComment.ts`: sticky comment (paginated lookup by hidden
  header comment).
- `src/previewUrl.ts`: preview URL, `EXPIRY_DAYS` (30, matches the service).
- `action.yml`: inputs/outputs; `dist/` is the compiled bundle.

## Commands

```bash
npm ci
npm run all      # tsc, prettier, eslint, ncc package -> dist/, jest
```

There are no unit tests yet (`jest --passWithNoTests`).

## Rules that are easy to get wrong

- **Always rebuild and commit `dist/`** (`npm run package`) after changing
  `src/` or `action.yml`; the action runs `dist/index.js`, not `src/`. CI
  does not verify it is up to date.
- Keep it CommonJS: `@actions/core` 1.x and `@actions/github` 6.x. Newer
  majors are ESM-only and need tsconfig/ncc changes.
- Deployment failures must stay non-fatal (warn) so consumers without
  `deployments: write` keep working. Upload failures must fail the action.
- Don't change the environment name format (`pr-preview-<basename>`): it is
  the identity used to deactivate old deployments and by the cleanup sweep.
- Never pass the secret through a shell string; use `execa` with an args array.
- Fork PRs are skipped on purpose (no secrets).

## Testing end to end

Use a repo with `PRIMER_SPEC_PREVIEW_SECRET` set and a workflow that uses
`seshrs/upload-to-primer-spec-preview@<branch>`, then open a PR touching the
site (`seshrs/ci-playground` was used for this). Check the PR sidebar for the
deployment, the sticky comment, and the job summary. Setting
`cleanup_max_age_days: "0"` temporarily forces the expiry sweep.
Workflow files for `schedule`/`workflow_dispatch` only run from the default
branch.

## Releases

Consumers pin `@v2` (a moving major ref). `v1` is a *branch* from the old
version. Cut releases from `main` after `dist/` is rebuilt; keep the major
ref pointing at the latest release of that major.

## Git notes

Commits may be GPG-signed by default; signing needs an interactive pinentry.
