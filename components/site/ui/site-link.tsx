import type { ReactNode } from "react";
import Link from "next/link";
import { NEW_TAB_NOTE, isExternal, linkProps } from "@/lib/links";

interface SiteLinkProps {
  href: string;
  className?: string;
  children: ReactNode;
  onClick?: () => void;
}

/**
 * A text link. Internal links go through next/link; external ones open in a new tab with
 * rel="noopener noreferrer" and tell screen-reader users so.
 */
export function SiteLink({ href, className, children, onClick }: SiteLinkProps) {
  if (!isExternal(href)) {
    return (
      <Link href={href} className={className} onClick={onClick}>
        {children}
      </Link>
    );
  }
  return (
    <a {...linkProps(href)} className={className} onClick={onClick}>
      {children}
      <span className="sr-only">{NEW_TAB_NOTE}</span>
    </a>
  );
}
