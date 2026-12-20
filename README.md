# Upload to Primer Spec Preview

This GitHub Action uploads a built Jekyll site to the [Primer Spec Preview](https://github.com/seshrs/primer-spec-preview) service so every pull request gets a live preview URL. After uploading it:

- records a GitHub **deployment** (environment `pr-preview-<PR number>`), so the link appears as a "View deployment" button on the PR and on the repo's Environments page, where other PR activity can't bury it;
- posts (or updates) a single sticky **comment** on the PR with the link;
- writes the link to the job summary and the `preview_url` output.

Contact seshrs@umich.edu if you have questions.

## Inputs

| Input | Required | Default | Description |
| --- | --- | --- | --- |
| `GITHUB_TOKEN` | yes | | Pass `${{ secrets.GITHUB_TOKEN }}`. |
| `PRIMER_SPEC_PREVIEW_SECRET` | yes | | Secret expected by the preview service. Store it as an Actions secret (not a deploy key). |
| `site_directory_path` | no | `_site` | Directory containing the built site. |
| `custom_basename` | no | PR number | Basename for the preview URL (max 20 chars, no `/`). |
| `comment` | no | `true` | Post/update the sticky PR comment. |
| `deployment` | no | `true` | Record a GitHub deployment. |
| `cleanup_max_age_days` | no | `30` | Deployments older than this are marked inactive (see [Expired previews](#expired-previews)). |

**Output:** `preview_url`: the URL of the uploaded preview.

## Permissions

The workflow job needs:

```yaml
permissions:
  contents: read
  pull-requests: write   # sticky comment
  deployments: write     # deployment + cleanup
```

If `deployments: write` is missing, the action logs a warning and still uploads and comments.

## Limitations

- Pull requests from **forks** are skipped with a warning (GitHub withholds secrets from them).
- Runs on `node24`. Self-hosted runners must be recent enough to run Node 24 actions.

## Versions

- `v2`: Node 24 runtime, GitHub deployments, expiry cleanup. Workflows need `deployments: write` to get the deployment.
- `v1`: previous version (Node 12, comment only).

## Usage with Jekyll Site

Create a new workflow file in your repo at `.github/workflows/spec_preview.yml`. Add the following contents. Don't forget to update the lines marked as with `TODO:` comments.

```yaml
# GitHub Actions workflow to generate and upload spec previews to
# Primer Spec Preview (https://github.com/seshrs/primer-spec-preview).
name: Generate spec preview

# Define conditions for when to run this action.
# We'll only generate spec previews on Pull Requests, and only when the
# `docs/` directory has been modified.
on:
  pull_request:
    # `closed` lets the action mark the preview deployment as inactive.
    types: [opened, synchronize, reopened, closed]
    paths:
      # TODO: Change this to the directory containing your Jekyll site
      - "docs/**"

# A workflow run is made up of one or more jobs. Each job has an id.
# This workflow has only one job that builds and uploads the spec preview.
jobs:
  build-and-upload-site:
    name: Build and upload spec preview
    # Run the job on an Ubuntu machine. For specifications, see
    # https://github.com/actions/virtual-environments
    runs-on: ubuntu-latest

    # Needed to comment on the PR and to record the deployment.
    permissions:
      contents: read
      pull-requests: write
      deployments: write

    # Sequence of tasks for this job
    steps:
      # Check out latest code using a pre-existing GH action
      # Docs: https://github.com/actions/checkout
      - name: 📁 Checkout code
        uses: actions/checkout@v4

      # A Ruby environment is required to build Jekyll websites. Use the
      # official GH action provided by Ruby.
      # Docs: https://github.com/ruby/setup-ruby
      - name: 💎 Setup Ruby
        uses: ruby/setup-ruby@v1
        with:
          ruby-version: '3.3'

      # Build the Jekyll site. This GH action from the marketplace is
      # indirectly endorsed by Jekyll, and simply builds the Jekyll site
      # without deploying it. The Jekyll build output is placed in an `_site/`
      # directory.
      # Docs: https://github.com/limjh16/jekyll-action-ts
      - name: 🛠 Build Jekyll site
        uses: limjh16/jekyll-action-ts@v2
        with:
          enable_cache: true

      # Upload the site to Primer Spec Preview, comment on the PR and record a
      # GitHub deployment.
      # TODO: Store the Primer Spec Preview secret as an encrypted repo or
      # organization secret named `PRIMER_SPEC_PREVIEW_SECRET`.
      # Docs: https://docs.github.com/en/free-pro-team@latest/actions/reference/encrypted-secrets#creating-encrypted-secrets-for-an-organization
      # Docs: https://github.com/seshrs/upload-to-primer-spec-preview
      - name: 🚀 Upload to Primer Spec Preview
        uses: seshrs/upload-to-primer-spec-preview@v2
        with:
          GITHUB_TOKEN: ${{ secrets.GITHUB_TOKEN }}
          PRIMER_SPEC_PREVIEW_SECRET: ${{ secrets.PRIMER_SPEC_PREVIEW_SECRET }}
          # Optional (both default to "true"):
          # comment: "true"     # sticky PR comment (needs pull-requests: write)
          # deployment: "true"  # GitHub deployment (needs deployments: write)
```

The Jekyll build steps above should be skipped on `closed` events (add `if: github.event.action != 'closed'`), since the action only needs to deactivate the deployment then.

Pull requests from forks are skipped with a warning, since GitHub withholds secrets from them.

## Expired previews

The preview service deletes previews after 30 days, but GitHub has no expiry for deployments. The deployment's description states the expiry date, and every time the action runs on a pull request it also marks expired `pr-preview-*` deployments in the repo (from other PRs) as inactive. No extra workflow is needed.

Previews that expire while a repo has no PR activity stay marked active until the next run. If that bothers you, optionally add a scheduled workflow; outside `pull_request` events the action does only this cleanup:

```yaml
name: Expire spec previews
on:
  schedule:
    - cron: "17 3 * * *"
  workflow_dispatch:
permissions:
  deployments: write
jobs:
  cleanup:
    runs-on: ubuntu-latest
    steps:
      - uses: seshrs/upload-to-primer-spec-preview@v1
        with:
          GITHUB_TOKEN: ${{ secrets.GITHUB_TOKEN }}
```

## Troubleshooting

- **Upload fails with an HTTP error**: the action fails on non-2xx responses from the preview service. Check that `PRIMER_SPEC_PREVIEW_SECRET` is set on the repo (or shared from the org) and correct.
- **No deployment appears**: check the job log for "Could not create deployment"; usually `deployments: write` is missing.
- **"Site directory does not exist"**: the Jekyll build step must run first and produce `_site/` (or set `site_directory_path`).

## Contributing

See [AGENTS.md](AGENTS.md) for the layout, commands and release process. In short:

```bash
npm ci
npm run all   # build, format, lint, package (dist/), test
```

`dist/` is committed and is what GitHub runs, so rebuild and commit it with any change under `src/`.
