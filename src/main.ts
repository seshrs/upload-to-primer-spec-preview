import * as core from "@actions/core";
import * as github from "@actions/github";
import * as fs from "fs";
import execa from "execa";

import createOrUpdateComment from "./createOrUpdateComment";
import { createDeployment, deactivateDeployments } from "./deployment";
import cleanupExpiredDeployments from "./cleanupExpired";
import { getExpiryDate, getPreviewUrl, PREVIEW_HOST } from "./previewUrl";

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function getCleanupMaxAgeDays(): number {
  const maxAgeDays = Number(core.getInput("cleanup_max_age_days") || "30");
  if (!Number.isFinite(maxAgeDays) || maxAgeDays < 0) {
    throw new Error("cleanup_max_age_days must be a non-negative number");
  }
  return maxAgeDays;
}

async function run(): Promise<void> {
  try {
    const { context } = github;
    const pullRequest = context.payload.pull_request;
    if (!pullRequest) {
      // Outside of pull requests (schedule, workflow_dispatch, ...) the action
      // only retires expired preview deployments.
      const maxAgeDays = getCleanupMaxAgeDays();
      const token = core.getInput("GITHUB_TOKEN", { required: true });
      await cleanupExpiredDeployments(
        github.getOctokit(token),
        context.repo,
        maxAgeDays,
      );
      return;
    }
    const prNumber: number = pullRequest.number;

    // Secrets and write tokens are unavailable to workflows triggered by PRs
    // from forks, so there is nothing useful we can do.
    const headRepo = pullRequest.head?.repo?.full_name;
    const baseRepo = `${context.repo.owner}/${context.repo.repo}`;
    if (headRepo && headRepo !== baseRepo) {
      core.warning(
        "Skipping spec preview: pull requests from forks cannot access the secrets required to upload a preview.",
      );
      return;
    }

    const githubToken = core.getInput("GITHUB_TOKEN", { required: true });
    const octokit = github.getOctokit(githubToken);

    const siteDirectory = core.getInput("site_directory_path") || "_site";
    const shouldComment = core.getBooleanInput("comment");
    const shouldDeploy = core.getBooleanInput("deployment");

    let basename = prNumber.toString();
    const customBasename = core.getInput("custom_basename");
    if (customBasename) {
      if (customBasename.includes("/") || customBasename.length > 20) {
        throw new Error(`Invalid custom basename: ${customBasename}`);
      }
      basename = customBasename;
    }
    const previewUrl = getPreviewUrl(context.repo, basename);

    // When a PR is closed, just retire its deployment status.
    if (context.payload.action === "closed") {
      if (shouldDeploy) {
        await deactivateDeployments(octokit, context.repo, basename);
        core.info(`Marked deployments for ${basename} as inactive.`);
      }
      return;
    }

    const primerSpecPreviewSecret = core.getInput(
      "PRIMER_SPEC_PREVIEW_SECRET",
      { required: true },
    );
    core.setSecret(primerSpecPreviewSecret);

    core.info(
      `Uploading site preview from ${siteDirectory} for basename #${basename} on repo ${baseRepo}`,
    );

    if (
      !fs.existsSync(siteDirectory) ||
      !fs.statSync(siteDirectory).isDirectory()
    ) {
      core.setFailed(`Site directory does not exist: ${siteDirectory}`);
      return;
    }

    core.startGroup("🗜 Compress site archive...");
    await execa("tar", [
      "-C",
      siteDirectory,
      "-czf",
      "_site.tar.gz",
      "--dereference",
      ".",
    ]);
    core.info("Created _site.tar.gz");
    core.endGroup();

    core.startGroup("🚀 Upload site preview...");
    // Pass the secret via --form-string args (no shell involved). --fail-with-body
    // covers 4xx/5xx; --write-out lets us also reject 3xx (curl doesn't follow
    // redirects here, and a redirect means the upload was not accepted).
    const { stdout, stderr, exitCode } = await execa(
      "curl",
      [
        "--fail-with-body",
        "--silent",
        "--show-error",
        "--write-out",
        "\n%{http_code}",
        "--form-string",
        `repo=${baseRepo}`,
        "--form-string",
        `app_secret=${primerSpecPreviewSecret}`,
        "--form-string",
        `pr_number=${basename}`,
        "-F",
        "site=@_site.tar.gz",
        `${PREVIEW_HOST}/upload-site-preview`,
      ],
      { reject: false },
    );
    const statusIndex = stdout.lastIndexOf("\n");
    const status = stdout.slice(statusIndex + 1);
    core.info(stdout.slice(0, statusIndex));
    if (stderr) core.info(stderr);
    if (exitCode !== 0 || !/^2\d\d$/.test(status)) {
      throw new Error(
        `Preview upload failed (HTTP ${
          status || "unknown"
        }, curl exit ${exitCode})`,
      );
    }
    core.info("Uploaded to Primer Spec Preview");
    core.endGroup();

    if (shouldDeploy) {
      core.startGroup("📦 Create GitHub deployment");
      try {
        const deploymentId = await createDeployment(octokit, context.repo, {
          basename,
          ref: pullRequest.head?.sha || context.sha,
          previewUrl,
        });
        // Opportunistically retire expired previews of other PRs, so repos
        // don't need a separate scheduled workflow.
        await cleanupExpiredDeployments(
          octokit,
          context.repo,
          getCleanupMaxAgeDays(),
          deploymentId,
        );
      } catch (error) {
        // Most likely the workflow lacks `deployments: write`.
        core.warning(
          `Could not create deployment (does the workflow have 'deployments: write' permission?): ${errorMessage(
            error,
          )}`,
        );
      }
      core.endGroup();
    }

    if (shouldComment) {
      core.startGroup("💬 Comment on PR");
      await createOrUpdateComment(octokit, context.repo, prNumber, previewUrl);
      core.endGroup();
    }

    core.setOutput("preview_url", previewUrl);
    await core.summary
      .addHeading("Primer Spec Preview", 3)
      .addLink(previewUrl, previewUrl)
      .addBreak()
      .addRaw(`Available until ${getExpiryDate()}.`)
      .write();
  } catch (error) {
    core.setFailed(errorMessage(error));
  }
}

run();
