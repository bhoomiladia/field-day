import type { Metadata, Viewport } from "next";
import "./globals.css";
import { Providers } from "@/components/site/providers";

export const metadata: Metadata = {
  title: "Field Day · AI event planner with a built-in skeptic",
  description:
    "Three AI agents plan your event: Chair (Mastermind) breaks it down, Analyst (Workhorse) builds the schedule, budget and checklist, and Examiner (Devil's Advocate) checks every number and sends mistakes back to be fixed. Plans that hold, rain or shine.",
};

export const viewport: Viewport = { themeColor: "#f3ebdf" };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en">
      <body id="top" className="grain min-h-full bg-bg text-ink antialiased">
        <a href="#content" className="skip-link">
          Skip to content
        </a>
        <Providers>
          {children}
        </Providers>
      </body>
    </html>
  );
}
