import { useState } from "react";

/**
 * Az utolsó nem-null érték: bezáráskor (null) a modal / panel tartalma a
 * záró animáció végéig látható marad.
 */
export function useSticky<T>(value: T | null): T | null {
  const [last, setLast] = useState(value);
  if (value !== null && value !== last) setLast(value);
  return value ?? last;
}
