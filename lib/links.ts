/** The deployed app and its source code. */
export const LIVE_URL = "https://field-day-ochre.vercel.app";
export const REPO_URL = "https://github.com/bhoomiladia/field-day";

/** Props for a link: external URLs open in a new tab without handing the opener to the other site. */
export function linkProps(href: string): { href: string; target?: string; rel?: string } {
  return /^https?:\/\//.test(href) ? { href, target: "_blank", rel: "noopener noreferrer" } : { href };
}
