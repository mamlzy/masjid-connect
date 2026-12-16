import { useEffect, useState } from "react";

/** `value`, updated only after `ms` without further changes. */
export function useDebounce<T>(value: T, ms: number): T {
  const [pending, setPending] = useState(value);
  useEffect(() => {
    const id = setTimeout(() => setPending(value), ms);
    return () => clearTimeout(id);
  }, [value, ms]);
  return pending;
}
