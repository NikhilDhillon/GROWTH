/** Lets one press through, then ignores the rest of a double tap. */
export function createPressGate(windowMs: number, now: () => number = Date.now) {
  let last = -Infinity;
  return (action?: () => void) => {
    const at = now();
    if (at - last < windowMs) return false;
    last = at;
    action?.();
    return true;
  };
}
