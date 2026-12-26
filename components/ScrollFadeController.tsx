"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";

const FENETRES_SEL = ".tdr-modal, .tdr-scroll-panel";

function updateElementFades(el: Element) {
  const top = el.scrollTop;
  const max = el.scrollHeight - el.clientHeight;
  el.classList.toggle("fade-top", top > 4);
  el.classList.toggle("fade-bottom", max > 4 && top < max - 4);
}

export function ScrollFadeController() {
  const pathname = usePathname();
  const [pageTopFade, setPageTopFade] = useState(false);
  const [pageBottomFade, setPageBottomFade] = useState(false);

  useEffect(() => {
    const refreshAll = () => {
      document.querySelectorAll(FENETRES_SEL).forEach(updateElementFades);

      const doc = document.documentElement;
      const scrollTop = window.scrollY || doc.scrollTop || 0;
      const maxScroll = doc.scrollHeight - window.innerHeight;
      setPageTopFade(scrollTop > 4);
      setPageBottomFade(maxScroll > 4 && scrollTop < maxScroll - 4);
    };

    let rafId = 0;
    const scheduleRefresh = () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      rafId = window.requestAnimationFrame(() => {
        rafId = 0;
        refreshAll();
      });
    };

    const onScrollCapture = (event: Event) => {
      const target = event.target;
      if (target === document || target === document.documentElement) {
        scheduleRefresh();
        return;
      }
      if (target instanceof Element && target.matches(FENETRES_SEL)) {
        updateElementFades(target);
      }
    };

    const onToggleCapture = () => scheduleRefresh();

    refreshAll();
    document.addEventListener("scroll", onScrollCapture, true);
    document.addEventListener("toggle", onToggleCapture, true);
    window.addEventListener("resize", scheduleRefresh, { passive: true });

    const observer = new MutationObserver(scheduleRefresh);
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["open"],
    });

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      document.removeEventListener("scroll", onScrollCapture, true);
      document.removeEventListener("toggle", onToggleCapture, true);
      window.removeEventListener("resize", scheduleRefresh);
      observer.disconnect();
    };
  }, [pathname]);

  return (
    <>
      {/* Zone floue 120 px en haut de page (sous le header fixe) + flèche discrète */}
      <div
        aria-hidden="true"
        className={`epac-page-fade epac-page-fade-top ${
          pageTopFade ? "is-visible" : ""
        }`}
      >
        <svg
          viewBox="0 0 20 20"
          className="epac-fade-chevron epac-fade-chevron-up"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.75"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M5 12.5 L10 7.5 L15 12.5" />
        </svg>
      </div>

      {/* Zone floue 120 px en bas de page + flèche discrète */}
      <div
        aria-hidden="true"
        className={`epac-page-fade epac-page-fade-bottom ${
          pageBottomFade ? "is-visible" : ""
        }`}
      >
        <svg
          viewBox="0 0 20 20"
          className="epac-fade-chevron epac-fade-chevron-down"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.75"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M5 7.5 L10 12.5 L15 7.5" />
        </svg>
      </div>
    </>
  );
}
