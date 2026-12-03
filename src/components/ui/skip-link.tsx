/**
 * First focusable element on the page: lets keyboard and screen-reader users jump past
 * the header and navigation. The target is `<main id="main" tabIndex={-1}>`, so focus
 * moves there in every browser, not just the scroll position.
 */
export function SkipLink() {
  return (
    <a
      href="#main"
      className="sr-only z-50 rounded-md bg-primary text-primary-foreground focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:px-4 focus:py-2"
    >
      Skip to content
    </a>
  );
}
