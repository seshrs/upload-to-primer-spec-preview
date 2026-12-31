import * as core from "@actions/core";
import { GitHub } from "@actions/github/lib/utils";
import { getExpiryDate } from "./previewUrl";

type Octokit = InstanceType<typeof GitHub>;
type RepoType = {
  owner: string;
  repo: string;
};

export const ENVIRONMENT_PREFIX = "pr-preview-";

export function environmentName(basename: string): string {
  return `${ENVIRONMENT_PREFIX}${basename}`;
}

/**
 * Records a successful deployment (shown as a "View deployment" button on the
 * PR and in the repo's Environments page) and marks older deployments of the
 * same environment as inactive.
 */
export async function createDeployment(
  octokit: Octokit,
  repo: RepoType,
  options: { basename: string; ref: string; previewUrl: string },
): Promise<number> {
  const environment = environmentName(options.basename);
  const { data } = await octokit.rest.repos.createDeployment({
    ...repo,
    ref: options.ref,
    environment,
    description: "Primer Spec Preview",
    auto_merge: false,
    required_contexts: [],
    transient_environment: true,
    production_environment: false,
  });
  if (!("id" in data)) {
    throw new Error(`Could not create deployment: ${data.message}`);
  }

  await octokit.rest.repos.createDeploymentStatus({
    ...repo,
    deployment_id: data.id,
    state: "success",
    environment,
    environment_url: options.previewUrl,
    log_url: getRunUrl(repo),
    description: `Spec preview is ready (expires ${getExpiryDate()})`,
  });
  core.info(`Created deployment ${data.id} for environment ${environment}`);

  await deactivateDeployments(octokit, repo, options.basename, data.id);
  return data.id;
}

/**
 * Marks every deployment of the preview environment (except `exceptId`) as
 * inactive.
 */
export async function deactivateDeployments(
  octokit: Octokit,
  repo: RepoType,
  basename: string,
  exceptId?: number,
): Promise<void> {
  const environment = environmentName(basename);
  const deployments = await octokit.paginate(
    octokit.rest.repos.listDeployments,
    { ...repo, environment, per_page: 100 },
  );
  for (const deployment of deployments) {
    if (deployment.id === exceptId) continue;
    await octokit.rest.repos.createDeploymentStatus({
      ...repo,
      deployment_id: deployment.id,
      state: "inactive",
    });
  }
}

function getRunUrl(repo: RepoType): string {
  const server = process.env.GITHUB_SERVER_URL || "https://github.com";
  return `${server}/${repo.owner}/${repo.repo}/actions/runs/${process.env.GITHUB_RUN_ID}`;
}
