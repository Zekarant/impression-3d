import { useState, useCallback, useRef, useEffect } from 'react';

export function useToast(durationMs = 3000) {
  const [toast, setToast] = useState(null);
  const timer = useRef(null);

  const show = useCallback((msg, type = 'success') => {
    if (timer.current) clearTimeout(timer.current);
    setToast({ msg, type, id: Date.now() });
    timer.current = setTimeout(() => setToast(null), durationMs);
  }, [durationMs]);

  useEffect(() => () => timer.current && clearTimeout(timer.current), []);

  return { toast, show };
}
