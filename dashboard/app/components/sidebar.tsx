"use client";

import Link from "next/link";
import { PanelLeft } from "lucide-react";
import { useEffect, useState } from "react";
import { iconButton } from "./ui";

const links = [
  ["posts", "Posts"],
  ["tags", "Tags"],
  ["keywords", "Keywords"],
  ["places", "Places"],
] as const;

export function Sidebar({
  active,
  onNavigate,
}: {
  active: string;
  onNavigate?: (href: string) => void;
}) {
  const [collapsed, setCollapsed] = useState(false);
  useEffect(() => {
    const media = matchMedia("(max-width: 720px)");
    const update = () => setCollapsed(media.matches);
    update();
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);
  return (
    <>
      <aside className={`fixed inset-y-0 left-0 z-20 flex w-[calc(100dvw-4rem)] flex-col overflow-hidden border-r border-[#dfe2e5] bg-white text-[#394a54] transition-transform duration-200 md:static md:z-auto md:w-60 md:translate-x-0 ${collapsed ? "-translate-x-full md:w-16" : "translate-x-0"}`}>
        <div className="flex h-16 items-center justify-between gap-2 border-b border-[#dfe2e5] px-3">
          {!collapsed && <strong className="ml-3">min3rd</strong>}
          <button
            className={`${iconButton} shrink-0`}
            onClick={() => setCollapsed((value) => !value)}
            aria-label={collapsed ? "Open sidebar" : "Collapse sidebar"}
          >
            <PanelLeft size={18} />
          </button>
        </div>
        <nav className={`grid gap-1 p-3 ${collapsed ? "md:px-2" : ""}`}>
          {links.map(([key, label]) => (
            <Link
              className={`flex items-center gap-2 rounded-[.45rem] px-3 py-2 text-sm whitespace-nowrap transition-colors hover:bg-[#e9f8f1] ${key === active ? "bg-[#e9f8f1] text-[#057249]" : ""} ${collapsed ? "md:grid md:place-items-center md:px-0" : ""}`}
              href={`/${key}`}
              key={key}
              onClick={(event) => {
                if (matchMedia("(max-width: 720px)").matches)
                  setCollapsed(true);
                if (!onNavigate) return;
                event.preventDefault();
                onNavigate(`/${key}`);
              }}
            >
              <span className={`hidden size-2 rounded-full bg-current ${collapsed ? "md:block" : ""}`} aria-hidden="true" />
              <span className={collapsed ? "md:hidden" : ""}>{label}</span>
            </Link>
          ))}
        </nav>
      </aside>
      {collapsed && (
        <button
          className={`${iconButton} fixed top-3 left-3 z-[19] border border-[#dfe2e5] bg-white shadow-[0_4px_12px_#17252a1c] md:hidden`}
          onClick={() => setCollapsed(false)}
          aria-label="Open sidebar"
        >
          <PanelLeft size={18} />
        </button>
      )}
    </>
  );
}
