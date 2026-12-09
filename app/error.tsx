"use client";

// Error boundary for every page under the root layout: a render error shows this instead of a blank page.

import { useEffect } from "react";

/** Fallback UI with a retry, per the error.js file convention (node_modules/next/dist/docs/app/api-reference/file-conventions/error.md). */
export default function ErrorPage({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error("[field-day] page crashed:", error);
  }, [error]);

  return (
    <main id="content" className="wrap grid min-h-[60vh] place-content-center gap-4 py-32 text-center">
      <h1 className="display text-4xl">Something went wrong.</h1>
      <p className="text-ash">This page hit an unexpected error. Try again, and if it keeps happening, reload the page.</p>
      <div>
        <button type="button" className="btn btn-primary" onClick={retry}>
          Try again
        </button>
      </div>
    </main>
  );
}
