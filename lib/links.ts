/** The deployed app and its source code. */
export const LIVE_URL = "https://field-day-ochre.vercel.app";
export const REPO_URL = "https://github.com/bhoomiladia/field-day";

/** Told to screen-reader users on every link that opens a new tab, so the context change is not a surprise. */
export const NEW_TAB_NOTE = " (opens in a new tab)";

/** Attributes for an anchor element. */
export interface LinkProps {
  href: string;
  target?: string;
  rel?: string;
}

/** True for absolute http(s) URLs, which leave the site. */
export function isExternal(href: string): boolean {
  return /^https?:\/\//i.test(href);
}

/** Props for a link: external URLs open in a new tab without handing the opener to the other site. */
export function linkProps(href: string): LinkProps {
  return isExternal(href) ? { href, target: "_blank", rel: "noopener noreferrer" } : { href };
}
