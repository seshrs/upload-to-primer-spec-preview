export const PREVIEW_HOST = "https://preview.sesh.rs";

export function getPreviewUrl(
  repo: { owner: string; repo: string },
  basename: string,
): string {
  return `${PREVIEW_HOST}/previews/${repo.owner}/${repo.repo}/${basename}/`;
}

// How long the Primer Spec Preview service keeps an uploaded preview.
export const EXPIRY_DAYS = 30;

export function getExpiryDate(): string {
  const date = new Date();
  date.setDate(date.getDate() + EXPIRY_DAYS);
  return date.toDateString();
}
