import { useEffect, useState } from "react";

/** `nilai` yang baru berubah setelah `ms` tanpa perubahan lagi. */
export function useDebounce<T>(value: T, ms: number): T {
  const [pending, setPending] = useState(value);
  useEffect(() => {
    const id = setTimeout(() => setPending(value), ms);
    return () => clearTimeout(id);
  }, [value, ms]);
  return pending;
}
