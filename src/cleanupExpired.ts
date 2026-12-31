import * as core from "@actions/core";
import { GitHub } from "@actions/github/lib/utils";
import { ENVIRONMENT_PREFIX } from "./deployment";

type Octokit = InstanceType<typeof GitHub>;
type RepoType = {
  owner: string;
  repo: string;
};

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Marks preview deployments as inactive once their latest status is older
 * than `maxAgeDays` (the preview service deletes previews after that time).
 */
export default async function cleanupExpiredDeployments(
  octokit: Octokit,
  repo: RepoType,
  maxAgeDays: number,
  exceptId?: number,
): Promise<void> {
  const cutoff = Date.now() - maxAgeDays * DAY_MS;
  const deployments = await octokit.paginate(
    octokit.rest.repos.listDeployments,
    { ...repo, per_page: 100 },
  );

  let deactivated = 0;
  for (const deployment of deployments) {
    if (!deployment.environment.startsWith(ENVIRONMENT_PREFIX)) continue;
    if (deployment.id === exceptId) continue;
    // A deployment's latest status can't predate the deployment itself, so a
    // recent deployment can't be expired. Saves an API call.
    if (new Date(deployment.created_at).getTime() > cutoff) continue;

    // Statuses are returned newest first.
    const { data: statuses } = await octokit.rest.repos.listDeploymentStatuses({
      ...repo,
      deployment_id: deployment.id,
      per_page: 1,
    });
    const latest = statuses[0];
    if (!latest || latest.state !== "success") continue;
    if (new Date(latest.created_at).getTime() > cutoff) continue;

    await octokit.rest.repos.createDeploymentStatus({
      ...repo,
      deployment_id: deployment.id,
      state: "inactive",
      description: "Spec preview expired",
    });
    core.info(
      `Marked ${deployment.environment} (deployment ${deployment.id}) inactive.`,
    );
    deactivated++;
  }
  core.info(
    `Checked ${deployments.length} deployments; marked ${deactivated} expired.`,
  );
}
