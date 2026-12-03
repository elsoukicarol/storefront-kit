"use client";

import { createContext, Fragment, useCallback, useContext, useState } from "react";

const ResetContext = createContext<() => void>(() => {});

/**
 * Wraps a "new …" form. Next keeps visited routes mounted (hidden) with their
 * state, so without this, coming back to /new would show the last thing you
 * created. Editors call `useResetForm()` after a successful create, inside the
 * same transition as the navigation away, to start the next visit blank.
 */
export function FreshForm({ children }: { children: React.ReactNode }) {
  const [generation, setGeneration] = useState(0);
  const reset = useCallback(() => setGeneration((n) => n + 1), []);
  return (
    <ResetContext value={reset}>
      <Fragment key={generation}>{children}</Fragment>
    </ResetContext>
  );
}

export function useResetForm() {
  return useContext(ResetContext);
}
