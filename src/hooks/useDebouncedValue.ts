"use client";

import * as React from "react";

/**
 * Returns a debounced copy of `value` that only updates after `delayMs`
 * of inactivity. Keeps search inputs responsive without spamming API routes.
 */
export function useDebouncedValue<T>(value: T, delayMs = 250): T {
  const [debounced, setDebounced] = React.useState<T>(value);

  React.useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebounced(value);
    }, delayMs);
    return () => window.clearTimeout(timer);
  }, [value, delayMs]);

  return debounced;
}
