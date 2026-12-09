import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "Page not found · Field Day" };

/** The 404 page, per the not-found.js file convention (node_modules/next/dist/docs/app/api-reference/file-conventions/not-found.md). */
export default function NotFound() {
  return (
    <main id="content" className="wrap grid min-h-[60vh] place-content-center gap-4 py-32 text-center">
      <p className="kicker">404</p>
      <h1 className="display text-4xl">This page doesn&apos;t exist.</h1>
      <p className="text-ash">The link may be old, or the address mistyped.</p>
      <div className="flex flex-wrap justify-center gap-3">
        <Link href="/app" className="btn btn-primary">
          Plan an event
        </Link>
        <Link href="/" className="btn btn-ghost">
          Go to the home page
        </Link>
      </div>
    </main>
  );
}
