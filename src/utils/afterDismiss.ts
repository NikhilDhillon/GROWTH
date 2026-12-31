import { useMemo, useRef } from "react";
import { Platform } from "react-native";

/**
 * iOS freezes if a page changes while a Modal is still sliding away. Hand `after` the next step
 * and pass `onDismiss` to the Modal: the step runs once it has gone, or shortly after where
 * onDismiss never fires (Android, or a Modal that was already closed).
 */
export function useAfterDismiss() {
  const next = useRef<(() => void) | null>(null);
  return useMemo(() => {
    const run = () => { const step = next.current; next.current = null; step?.(); };
    return { onDismiss: run, after: (step: () => void) => { next.current = step; setTimeout(run, Platform.OS === "ios" ? 600 : 60); } };
  }, []);
}
