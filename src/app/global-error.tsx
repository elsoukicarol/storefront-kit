"use client";

/**
 * Last-resort error page, shown when the root layout itself fails. It replaces the whole
 * document and gets none of the app's styles or brand, so it is plain, uses the OS's
 * system colors (light or dark), and names itself with a <title> for screen readers.
 */
export default function GlobalError({ retry }: { error: unknown; retry: () => void }) {
  return (
    <html lang="en">
      <body
        style={{
          margin: 0,
          minHeight: "100dvh",
          display: "grid",
          placeItems: "center",
          fontFamily: "system-ui, sans-serif",
          background: "Canvas",
          color: "CanvasText",
          colorScheme: "light dark",
        }}
      >
        <title>Something went wrong</title>
        <main style={{ maxWidth: "32rem", padding: "1.5rem", textAlign: "center" }}>
          <h1 style={{ fontSize: "1.5rem" }}>Something went wrong</h1>
          <p>The page couldn&apos;t be loaded. Please try again in a moment.</p>
          <p style={{ display: "flex", gap: "1rem", justifyContent: "center" }}>
            <button type="button" onClick={() => retry()} style={{ font: "inherit" }}>
              Try again
            </button>
            {/* A full reload, not next/link: the app around this page has failed. */}
            {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
            <a href="/">Go to the home page</a>
          </p>
        </main>
      </body>
    </html>
  );
}
