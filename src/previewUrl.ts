export const PREVIEW_HOST = "https://preview.sesh.rs";

export function getPreviewUrl(
  repo: { owner: string; repo: string },
  basename: string
): string {
  return `${PREVIEW_HOST}/previews/${repo.owner}/${repo.repo}/${basename}/`;
}

export function getExpiryDate(): string {
  const date = new Date();
  date.setDate(date.getDate() + 30);
  return date.toDateString();
}
