"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";

const SHOW_DELAY_MS = 300;
const MIN_VISIBLE_MS = 400;
const EXIT_DURATION_MS = 200;

function isSameOriginNavigation(anchor: HTMLAnchorElement) {
  if (anchor.target === "_blank" || anchor.hasAttribute("download")) return false;
  if (anchor.dataset.noLoadingTransition !== undefined) return false;
  if (anchor.origin !== window.location.origin) return false;
  if (anchor.href === window.location.href) return false;
  return true;
}

export function beginSurfaceLoadingTransition(href?: string) {
  window.dispatchEvent(new CustomEvent("surface:loading-start", { detail: { href } }));
}

export default function SurfaceLoadingTransition() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const routeKey = `${pathname}?${searchParams.toString()}`;
  const [visible, setVisible] = useState(false);
  const [exiting, setExiting] = useState(false);
  const showTimerRef = useRef<number | null>(null);
  const hideTimerRef = useRef<number | null>(null);
  const startedAtRef = useRef<number | null>(null);
  const pendingRef = useRef(false);
  const routeKeyRef = useRef(routeKey);

  useEffect(() => {
    const clearTimers = () => {
      if (showTimerRef.current !== null) window.clearTimeout(showTimerRef.current);
      if (hideTimerRef.current !== null) window.clearTimeout(hideTimerRef.current);
      showTimerRef.current = null;
      hideTimerRef.current = null;
    };

    const start = () => {
      pendingRef.current = true;
      clearTimers();
      setExiting(false);

      if (visible) return;

      showTimerRef.current = window.setTimeout(() => {
        startedAtRef.current = Date.now();
        setVisible(true);
        showTimerRef.current = null;
      }, SHOW_DELAY_MS);
    };

    const handleDocumentClick = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      const anchor = target?.closest("a");
      if (anchor instanceof HTMLAnchorElement && isSameOriginNavigation(anchor)) start();
    };

    const handleExplicitStart = () => start();
    document.addEventListener("click", handleDocumentClick, true);
    window.addEventListener("surface:loading-start", handleExplicitStart);

    return () => {
      clearTimers();
      document.removeEventListener("click", handleDocumentClick, true);
      window.removeEventListener("surface:loading-start", handleExplicitStart);
    };
  }, [visible]);

  useEffect(() => {
    if (routeKeyRef.current === routeKey) return;
    const wasPending = pendingRef.current;
    routeKeyRef.current = routeKey;
    if (!wasPending) return;
    pendingRef.current = false;

    if (showTimerRef.current !== null) {
      window.clearTimeout(showTimerRef.current);
      showTimerRef.current = null;
      return;
    }

    const elapsed = Date.now() - (startedAtRef.current ?? Date.now());
    const finish = () => {
      setExiting(true);
      hideTimerRef.current = window.setTimeout(() => {
        setVisible(false);
        setExiting(false);
        startedAtRef.current = null;
        hideTimerRef.current = null;
      }, EXIT_DURATION_MS);
    };

    hideTimerRef.current = window.setTimeout(finish, Math.max(0, MIN_VISIBLE_MS - elapsed));
  }, [routeKey]);

  if (!visible) return null;

  return (
    <div
      className={`surface-loading-transition${exiting ? " surface-loading-transition--exiting" : ""}`}
      role="status"
      aria-live="polite"
      aria-label="Loading"
    >
      <svg className="surface-loading-mark" viewBox="0 0 800 800" role="presentation" aria-hidden="true">
        <rect x="0" y="0" width="100" height="100" className="r-1" />
        <rect x="100" y="0" width="100" height="100" className="r-7" />
        <rect x="200" y="0" width="100" height="100" className="r-3" />
        <rect x="300" y="0" width="100" height="100" className="r-12" />
        <rect x="400" y="0" width="100" height="100" className="r-5" />
        <rect x="500" y="0" width="100" height="100" className="r-15" />
        <rect x="600" y="0" width="100" height="100" className="r-2" />
        <rect x="700" y="0" width="100" height="100" className="r-9" />
        <rect x="0" y="100" width="100" height="100" className="r-14" />
        <rect x="100" y="100" width="100" height="100" className="r-4" />
        <rect x="200" y="100" width="100" height="100" className="r-11" />
        <rect x="300" y="100" width="100" height="100" className="r-8" />
        <rect x="400" y="100" width="100" height="100" className="r-16" />
        <rect x="500" y="100" width="100" height="100" className="r-6" />
        <rect x="600" y="100" width="100" height="100" className="r-10" />
        <rect x="700" y="100" width="100" height="100" className="r-13" />
        <rect x="0" y="200" width="100" height="100" className="r-6" />
        <rect x="100" y="200" width="100" height="100" className="r-13" />
        <rect x="200" y="200" width="100" height="100" className="r-2" />
        <rect x="300" y="200" width="100" height="100" className="r-10" />
        <rect x="400" y="200" width="100" height="100" className="r-7" />
        <rect x="500" y="200" width="100" height="100" className="r-1" />
        <rect x="600" y="200" width="100" height="100" className="r-14" />
        <rect x="700" y="200" width="100" height="100" className="r-5" />
        <rect x="0" y="300" width="100" height="100" className="r-9" />
        <rect x="100" y="300" width="100" height="100" className="r-15" />
        <rect x="200" y="300" width="100" height="100" className="r-5" />
        <rect x="300" y="300" width="100" height="100" className="r-3" />
        <rect x="400" y="300" width="100" height="100" className="r-12" />
        <rect x="500" y="300" width="100" height="100" className="r-8" />
        <rect x="600" y="300" width="100" height="100" className="r-4" />
        <rect x="700" y="300" width="100" height="100" className="r-11" />
        <rect x="0" y="400" width="100" height="100" className="r-12" />
        <rect x="100" y="400" width="100" height="100" className="r-3" />
        <rect x="200" y="400" width="100" height="100" className="r-16" />
        <rect x="300" y="400" width="100" height="100" className="r-7" />
        <rect x="400" y="400" width="100" height="100" className="r-2" />
        <rect x="500" y="400" width="100" height="100" className="r-11" />
        <rect x="600" y="400" width="100" height="100" className="r-15" />
        <rect x="700" y="400" width="100" height="100" className="r-1" />
        <rect x="0" y="500" width="100" height="100" className="r-8" />
        <rect x="100" y="500" width="100" height="100" className="r-10" />
        <rect x="200" y="500" width="100" height="100" className="r-1" />
        <rect x="300" y="500" width="100" height="100" className="r-14" />
        <rect x="400" y="500" width="100" height="100" className="r-6" />
        <rect x="500" y="500" width="100" height="100" className="r-4" />
        <rect x="600" y="500" width="100" height="100" className="r-13" />
        <rect x="700" y="500" width="100" height="100" className="r-7" />
        <rect x="0" y="600" width="100" height="100" className="r-4" />
        <rect x="100" y="600" width="100" height="100" className="r-16" />
        <rect x="200" y="600" width="100" height="100" className="r-8" />
        <rect x="300" y="600" width="100" height="100" className="r-5" />
        <rect x="400" y="600" width="100" height="100" className="r-10" />
        <rect x="500" y="600" width="100" height="100" className="r-13" />
        <rect x="600" y="600" width="100" height="100" className="r-3" />
        <rect x="700" y="600" width="100" height="100" className="r-12" />
        <rect x="0" y="700" width="100" height="100" className="r-11" />
        <rect x="100" y="700" width="100" height="100" className="r-2" />
        <rect x="200" y="700" width="100" height="100" className="r-15" />
        <rect x="300" y="700" width="100" height="100" className="r-9" />
        <rect x="400" y="700" width="100" height="100" className="r-14" />
        <rect x="500" y="700" width="100" height="100" className="r-7" />
        <rect x="600" y="700" width="100" height="100" className="r-6" />
        <rect x="700" y="700" width="100" height="100" className="r-16" />
      </svg>
    </div>
  );
}