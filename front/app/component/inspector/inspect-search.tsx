'use client'

import { Search } from "lucide-react";
import { createPortal } from "react-dom";
import { useEffect, useRef, useState } from "react";
import { maruburi } from "@/app/lib/localfont";

declare global {
  interface Window { PagefindUI?: new (options: { element: HTMLElement; bundlePath: string; showImages: boolean; resetStyles: boolean; translations: Record<string, string> }) => { destroy: () => void } }
}

const englishTranslations = {
  placeholder: "Search",
  clear_search: "Clear",
  load_more: "Load more results",
  search_label: "Search this site",
  filters_label: "Filters",
  zero_results: "No results for [SEARCH_TERM]",
  many_results: "[COUNT] results for [SEARCH_TERM]",
  one_result: "[COUNT] result for [SEARCH_TERM]",
  total_zero_results: "No results",
  total_one_result: "[COUNT] result",
  total_many_results: "[COUNT] results",
  alt_search: "No results for [SEARCH_TERM]. Showing results for [DIFFERENT_TERM] instead.",
  search_suggestion: "No results for [SEARCH_TERM]. Try one of the following terms:",
  searching: "Searching for [SEARCH_TERM]",
  results_label: "Search results",
  keyboard_navigate: "navigate",
  keyboard_select: "select",
  keyboard_clear: "clear",
  keyboard_close: "close",
  keyboard_search: "search",
  error_search: "Search failed",
  filter_selected_one: "[COUNT] selected",
  filter_selected_many: "[COUNT] selected",
  input_hint: "Results appear while you type",
  loading: "Loading",
};

// Pagefind creates result elements at runtime. Edit these Tailwind classes directly
// to change the search result typography and spacing.
const pagefindTailwindClasses = {
  result: ["!py-6"],
  title: [`${maruburi.className}`, "!text-xl", "!text-text-900"],
  excerpt: ["!font-sans", "!leading-relaxed", "!text-text-700"],
  link: ["hover:!text-green-600"],
};

function applyPagefindTailwindClasses(mount: HTMLElement) {
  mount.querySelectorAll(".pagefind-ui__result").forEach((element) => element.classList.add(...pagefindTailwindClasses.result));
  mount.querySelectorAll(".pagefind-ui__result-title").forEach((element) => element.classList.add(...pagefindTailwindClasses.title));
  mount.querySelectorAll(".pagefind-ui__result-excerpt").forEach((element) => element.classList.add(...pagefindTailwindClasses.excerpt));
  mount.querySelectorAll(".pagefind-ui__result-link").forEach((element) => element.classList.add(...pagefindTailwindClasses.link));
}

function loadAsset(tag: "link" | "script", url: string) {
  return new Promise<void>((resolve, reject) => {
    const existing = document.querySelector(`${tag}[data-pagefind-asset="${url}"]`);
    if (existing) return resolve();
    const element = document.createElement(tag);
    element.dataset.pagefindAsset = url;
    if (tag === "link") { (element as HTMLLinkElement).rel = "stylesheet"; (element as HTMLLinkElement).href = url; }
    else (element as HTMLScriptElement).src = url;
    element.onload = () => resolve();
    element.onerror = () => reject(new Error("Unable to load Pagefind UI."));
    document.head.appendChild(element);
  });
}

export default function InspectSearch() {
  const modalRef = useRef<HTMLDivElement>(null);
  const mountRef = useRef<HTMLDivElement>(null);
  const uiRef = useRef<{ destroy: () => void } | null>(null);
  const styleObserverRef = useRef<MutationObserver | null>(null);
  const [mounted, setMounted] = useState(false);
  const close = () => {
    styleObserverRef.current?.disconnect();
    styleObserverRef.current = null;
    uiRef.current?.destroy();
    uiRef.current = null;
    mountRef.current?.replaceChildren();
    modalRef.current?.setAttribute("hidden", "");
  };
  const open = async () => {
    const modal = modalRef.current;
    if (!modal) return;
    modal.removeAttribute("hidden");
    const mount = mountRef.current;
    if (!mount) return;
    try {
      await Promise.all([loadAsset("link", "/pagefind/pagefind-ui.css"), loadAsset("script", "/pagefind/pagefind-ui.js")]);
      if (modal.hidden || !modal.isConnected || uiRef.current) return;
      uiRef.current = new window.PagefindUI!({ element: mount, bundlePath: "/pagefind/", showImages: false, resetStyles: true, translations: englishTranslations });
      mount.querySelector<HTMLInputElement>(".pagefind-ui__search-input")?.focus({ preventScroll: true });
      applyPagefindTailwindClasses(mount);
      styleObserverRef.current = new MutationObserver(() => applyPagefindTailwindClasses(mount));
      styleObserverRef.current.observe(mount, { childList: true, subtree: true });
    } catch { close(); }
  };
  useEffect(() => { setMounted(true); return () => { styleObserverRef.current?.disconnect(); uiRef.current?.destroy(); }; }, []);
  const modal = <div ref={modalRef} hidden className="fixed inset-0 z-[100] grid place-items-center overflow-hidden bg-text-950/40 p-4" role="dialog" aria-modal="true"><button type="button" aria-label="Close search" onClick={close} className="absolute inset-0 cursor-default"/><div className="relative z-10 w-full max-w-2xl"><div ref={mountRef} className="pagefind-ui-mount h-[50vh] overflow-hidden rounded-lg bg-background p-4 shadow-2xl"/></div></div>;
  return <>{<button type="button" onClick={open} className="shrink-0 h-9 w-full rounded-full border-3 border-transparent bg-button-100 px-3 text-left font-medium text-text-700 transition-colors hover:border-green-500/40 focus-visible:border-green-500/50 focus-visible:outline-none"><span className="flex items-center gap-1"><Search size={15}/><span>Search...</span></span></button>}{mounted && createPortal(modal, document.body)}</>;
}
