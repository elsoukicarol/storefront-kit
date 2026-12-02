import Link from "next/link";

import { Button } from "@/components/ui/button";

/** Rendered by `forbidden()`: signed in, but this role can't open the page. */
export default function Forbidden() {
  return (
    <main
      id="main"
      className="mx-auto flex max-w-xl flex-1 flex-col items-center justify-center px-6 py-24 text-center"
    >
      <p className="text-sm font-medium text-muted-foreground">403</p>
      <h1 className="mt-2 text-3xl font-semibold tracking-tight">You don&rsquo;t have access</h1>
      <p className="mt-3 text-muted-foreground">
        Your account doesn&rsquo;t have permission to view this page. If you think it should, ask
        the store owner.
      </p>
      <div className="mt-8 flex gap-3">
        <Button asChild>
          <Link href="/">Back to the store</Link>
        </Button>
      </div>
    </main>
  );
}
