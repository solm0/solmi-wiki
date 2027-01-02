"use client";

import {useMissingMedia} from "./missing-media";
import { usePathname } from "next/navigation";
import Link from "next/link";
import { PanelLeft } from "lucide-react";
import { useEffect, useState } from "react";
import { iconButton } from "./ui";

const links = [
  ["posts", "Posts"],
  ["tags", "Tags"],
  ["keywords", "Keywords"],
  ["places", "Places"],
  ["media", "Media"],
] as const;

export function Sidebar({
  active,
  onNavigate,
}: {
  active: string;
  onNavigate?: (href: string) => void;
}) {
  const {report,error}=useMissingMedia();
  const count=report.files.filter(f=>f.uses.length).length;
  const pathname = usePathname();
  const [counts, setCounts] = useState<Record<(typeof links)[number][0], number>>();
  useEffect(() => {
    let controller: AbortController | undefined;
    const refresh = async () => {
      controller?.abort();
      controller = new AbortController();
      const { signal } = controller;
      try {
        const response = await fetch("/api/sidebar-counts", { signal });
        if (!response.ok) throw Error();
        const data = await response.json();
        if (!signal.aborted) setCounts(data);
      } catch {
        if (!signal.aborted) setCounts(undefined);
      }
    };
    void refresh();
    window.addEventListener("focus", refresh);
    window.addEventListener("sidebar-counts-changed", refresh);
    return () => {
      controller?.abort();
      window.removeEventListener("focus", refresh);
      window.removeEventListener("sidebar-counts-changed", refresh);
    };
  }, [pathname]);
  const [collapsed, setCollapsed] = useState(false);
  useEffect(() => {
    const media = matchMedia("(max-width: 767px)");
    const update = () => setCollapsed(media.matches);
    update();
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);
  return (
      <aside className={`fixed inset-y-0 left-0 z-20 flex flex-col overflow-hidden border-r border-[#dfe2e5] bg-white text-[#394a54] transition-[width] duration-200 md:static md:z-auto ${collapsed ? "h-16 w-16 border-0 md:h-auto md:border-r" : "w-[calc(100dvw-4rem)] md:w-60"}`}>
        <div className="flex h-16 items-center justify-between gap-2 border-b border-[#dfe2e5] px-3">
          {!collapsed && <strong className="ml-3">min3rd</strong>}
          <button
            className={`${iconButton} shrink-0 w-6 h-6`}
            onClick={() => setCollapsed((value) => !value)}
            aria-label={collapsed ? "Open sidebar" : "Collapse sidebar"}
          >
            <PanelLeft size={18} />
          </button>
        </div>
        <nav className={`grid gap-1 p-3 ${collapsed ? "hidden md:grid md:px-2" : ""}`}>
          {links.map(([key, label]) => (
            <Link
              className={`grid items-center gap-2 rounded-[.45rem] px-3 py-2 text-sm whitespace-nowrap transition-colors hover:bg-[#e9f8f1] ${key === active ? "bg-[#e9f8f1] text-[#057249]" : ""} ${collapsed ? "md:place-items-center md:px-0" : "grid-cols-[1fr_auto]"}`}
              href={`/${key}`}
              key={key}
              onClick={(event) => {
                if (matchMedia("(max-width: 767px)").matches)
                  setCollapsed(true);
                if (!onNavigate) return;
                event.preventDefault();
                onNavigate(`/${key}`);
              }}
            >
              <span className={`hidden size-2 rounded-full bg-current ${collapsed ? "md:block" : ""}`} aria-hidden="true" />
              <span className={collapsed && !(key === "media" && (count > 0 || error)) ? "hidden" : "flex items-center gap-2"}>
                <span className={collapsed ? "md:hidden" : ""}>{label}</span>
                {key==="media"&&(count>0||error)&&<span title={error || "Missing files in use"} className="rounded bg-[#fff0ef] px-1.5 text-xs font-semibold text-[#ad3329]">{error?"!":count}</span>}
              </span>
              {!collapsed && counts && (
                <span className="justify-self-end text-xs tabular-nums opacity-70">
                  {counts[key].toLocaleString("en")}
                </span>
              )}
            </Link>
          ))}
        </nav>
      </aside>
  );
}
