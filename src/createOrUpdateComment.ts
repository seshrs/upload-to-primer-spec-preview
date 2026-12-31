import * as core from "@actions/core";
import { GitHub } from "@actions/github/lib/utils";
import { getExpiryDate } from "./previewUrl";

type Octokit = InstanceType<typeof GitHub>;
type RepoType = {
  owner: string;
  repo: string;
};

// This file's functionality was derived from:
// https://github.com/marocchino/sticky-pull-request-comment

const HEADER_COMMENT = "<!-- Primer Spec Preview PR Comment -->";

export default async function createOrUpdateComment(
  octokit: Octokit,
  repo: RepoType,
  prNumber: number,
  previewUrl: string,
): Promise<void> {
  const commentBody = `${HEADER_COMMENT}\nThe spec from this PR is available at ${previewUrl}.\n\n<sup>(Available until ${getExpiryDate()}.)</sup>`;
  core.info(`Using comment body:\n${commentBody}`);

  const previousCommentId = await findPreviousComment(octokit, repo, prNumber);
  if (previousCommentId) {
    core.info("Updating previous comment.");
    await octokit.rest.issues.updateComment({
      ...repo,
      comment_id: previousCommentId,
      body: commentBody,
    });
  } else {
    core.info("Creating new comment.");
    await octokit.rest.issues.createComment({
      ...repo,
      issue_number: prNumber,
      body: commentBody,
    });
  }
}

async function findPreviousComment(
  octokit: Octokit,
  repo: RepoType,
  issue_number: number,
): Promise<number | null> {
  // Paginate: a busy PR can have far more than the default page of 30
  // comments, and missing the sticky comment would create duplicates.
  const comments = await octokit.paginate(octokit.rest.issues.listComments, {
    ...repo,
    issue_number,
    per_page: 100,
  });
  return (
    comments.find((comment) => comment.body?.includes(HEADER_COMMENT))?.id ??
    null
  );
}
