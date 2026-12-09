import type { Metadata, Viewport } from "next";
import "./globals.css";
import { Providers } from "@/components/site/providers";
import { LIVE_URL } from "@/lib/links";

const title = "Field Day · AI event planner with a built-in skeptic";
const description =
  "Three AI agents plan your event: Chair (Mastermind) breaks it down, Analyst (Workhorse) builds the schedule, budget and checklist, and Examiner (Devil's Advocate) checks every number and sends mistakes back to be fixed. Plans that hold, rain or shine.";

export const metadata: Metadata = {
  // Absolute URLs for link previews (LinkedIn, WhatsApp, Slack) resolve against the live site.
  metadataBase: new URL(LIVE_URL),
  title,
  description,
  openGraph: { title, description, url: "/", siteName: "Field Day", type: "website" },
  twitter: { card: "summary", title, description },
};

export const viewport: Viewport = { themeColor: "#f3ebdf" };

/** The root layout: page background, the skip link and the global motion settings. */
export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en">
      <body id="top" className="grain min-h-full bg-bg text-ink antialiased">
        <a href="#content" className="skip-link">
          Skip to content
        </a>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
