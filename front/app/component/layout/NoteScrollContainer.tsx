'use client'

import { useCallback, useEffect, useLayoutEffect, useRef } from "react";
import { usePathname } from "next/navigation";

const MAX_SCROLL_ENTRIES = 3;
const NOTE_SCROLL_INDEX_KEY = "note-scroll:index";

function scrollToPhoto(wrapper: HTMLElement) {
  const hash = window.location.hash.slice(1);
  if (!/^photo-[a-f0-9-]{36}$/i.test(hash)) return false;
  const image = wrapper.querySelector<HTMLImageElement>(`[data-photo="${hash}"]`);
  if (!image) {
    wrapper.scrollTop = 0;
    return true;
  }
  const center = () => image.scrollIntoView({ block: "center", inline: "center" });
  center();
  if (!image.complete) {
    image.loading = "eager";
    image.addEventListener("load", () => {
      if (image.isConnected && window.location.hash === "#" + hash) center();
    }, { once: true });
  }
  return true;
}

function buildScrollKey(pathname: string, search: string) {
  return `note-scroll:${pathname}${search ? `?${search}` : ""}`;
}

function rememberScrollKey(storageKey: string) {
  const previousKeys: string[] = JSON.parse(sessionStorage.getItem(NOTE_SCROLL_INDEX_KEY) || "[]");
  const nextKeys = [
    storageKey,
    ...previousKeys.filter((key) => key !== storageKey),
  ].slice(0, MAX_SCROLL_ENTRIES);

  sessionStorage.setItem(NOTE_SCROLL_INDEX_KEY, JSON.stringify(nextKeys));

  const preserved = new Set(nextKeys);
  previousKeys.forEach((key) => {
    if (!preserved.has(key)) {
      sessionStorage.removeItem(key);
    }
  });
}

export default function NoteScrollContainer({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const wrapperRef = useRef<HTMLDivElement | null>(null);

  const saveScrollPosition = useCallback(() => {
    const el = wrapperRef.current;
    if (!el) return;

    const storageKey = buildScrollKey(pathname, window.location.search.slice(1));
    sessionStorage.setItem(storageKey, String(el.scrollTop));
    rememberScrollKey(storageKey);
  }, [pathname]);

  useEffect(() => {
    const onHashChange = () => {
      if (wrapperRef.current && scrollToPhoto(wrapperRef.current)) return;
      try { document.getElementById(decodeURIComponent(window.location.hash.slice(1)))?.scrollIntoView({ block: 'start' }); } catch { /* Ignore malformed hashes. */ }
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  useLayoutEffect(() => {
    const el = wrapperRef.current;
    if (!el) return;

    if (window.location.hash) {
      const scrollToHash = () => {
        if (scrollToPhoto(el)) return;
        try {
          const target = document.getElementById(decodeURIComponent(window.location.hash.slice(1)));
          if (target) el.scrollTop += target.getBoundingClientRect().top - el.getBoundingClientRect().top - 24;
        } catch { /* Ignore malformed hashes. */ }
      };
      scrollToHash();
      const frame = requestAnimationFrame(scrollToHash);
      return () => cancelAnimationFrame(frame);
    }

    const storageKey = buildScrollKey(pathname, window.location.search.slice(1));
    const saved = sessionStorage.getItem(storageKey);
    if (!saved) return;

    const top = Number(saved);
    if (Number.isNaN(top)) return;

    const restore = () => {
      el.scrollTop = top;
    };

    restore();
    requestAnimationFrame(restore);
  }, [pathname]);

  useEffect(() => {
    const el = wrapperRef.current;
    if (!el) return;

    const handleScroll = () => {
      saveScrollPosition();
    };

    const handlePageHide = () => {
      saveScrollPosition();
    };

    el.addEventListener("scroll", handleScroll, { passive: true });
    window.addEventListener("pagehide", handlePageHide);

    return () => {
      saveScrollPosition();
      el.removeEventListener("scroll", handleScroll);
      window.removeEventListener("pagehide", handlePageHide);
    };
  }, [saveScrollPosition]);

  return (
    <div
      id="note_wrapper"
      ref={wrapperRef}
      className="flex-1 w-full max-w-[47rem] min-w-0 flex pt-[40vh] text-text-900 break-normal md:break-keep overflow-y-scroll overflow-x-hidden focus:outline-0"
    >
      {children}
    </div>
  );
}
