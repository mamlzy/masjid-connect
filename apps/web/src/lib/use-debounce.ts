import { useEffect, useState } from "react";

/** `nilai` yang baru berubah setelah `ms` tanpa perubahan lagi. */
export function useDebounce<T>(nilai: T, ms: number): T {
  const [tertunda, setTertunda] = useState(nilai);
  useEffect(() => {
    const id = setTimeout(() => setTertunda(nilai), ms);
    return () => clearTimeout(id);
  }, [nilai, ms]);
  return tertunda;
}
