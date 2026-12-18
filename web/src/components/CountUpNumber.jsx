import { useEffect, useRef, useState } from 'react';

export function CountUpNumber({ value, duration = 360 }) {
  const [display, setDisplay] = useState(value ?? 0);
  const prevRef = useRef(value ?? 0);

  useEffect(() => {
    const target = Number.isFinite(value) ? value : 0;
    const start = prevRef.current;
    if (start === target) {
      setDisplay(target);
      return undefined;
    }

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) {
      prevRef.current = target;
      setDisplay(target);
      return undefined;
    }

    let rafId = null;
    const startTime = performance.now();

    const step = (now) => {
      const progress = Math.min(1, (now - startTime) / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      setDisplay(Math.round(start + (target - start) * eased));
      if (progress < 1) {
        rafId = requestAnimationFrame(step);
      } else {
        prevRef.current = target;
      }
    };

    rafId = requestAnimationFrame(step);
    return () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
    };
  }, [value, duration]);

  return <span>{display.toLocaleString()}</span>;
}
