import { useEffect, useRef, useState, useSyncExternalStore } from "react";

const subscribeResize = (callback) => {
  window.addEventListener("resize", callback);
  return () => window.removeEventListener("resize", callback);
};
const useMedia = (test) => useSyncExternalStore(subscribeResize, test);

export function useWindowSize() {
  const isMobile = useMedia(() => window.innerWidth < 700);
  const isTablet = useMedia(() => window.innerWidth < 960);
  return { isMobile, isTablet };
}

export function useDebounce(value, delay) {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);
  return debounced;
}

/** Calls `onReach` when the returned element scrolls into view (infinite lists). */
export function useReach(onReach, enabled) {
  const ref = useRef(null);
  const handler = useRef(onReach);
  useEffect(() => {
    handler.current = onReach;
  });
  useEffect(() => {
    if (!enabled || !ref.current) return;
    const observer = new IntersectionObserver((entries) => entries[0].isIntersecting && handler.current(), { rootMargin: "200px" });
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, [enabled]);
  return ref;
}

const subscribeOnline = (callback) => {
  window.addEventListener("online", callback);
  window.addEventListener("offline", callback);
  return () => {
    window.removeEventListener("online", callback);
    window.removeEventListener("offline", callback);
  };
};
export const useOnline = () => useSyncExternalStore(subscribeOnline, () => navigator.onLine);

export const isTouchDevice = () => window.matchMedia("(pointer: coarse)").matches;
