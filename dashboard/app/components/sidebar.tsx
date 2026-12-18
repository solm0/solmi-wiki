"use client";

import Link from "next/link";
import { PanelLeft } from "lucide-react";
import { useEffect, useState } from "react";

const links = [
  ["posts", "Posts"],
  ["categories", "Categories"],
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
      <aside className={`sidebar ${collapsed ? "collapsed" : ""}`}>
        <div className="side-actions">
          {!collapsed && <strong className="sidebar-brand">min3rd</strong>}
          <button
            className="sidebar-toggle"
            onClick={() => setCollapsed((value) => !value)}
            aria-label={collapsed ? "Open sidebar" : "Collapse sidebar"}
          >
            <PanelLeft size={18} />
          </button>
        </div>
        <nav>
          {links.map(([key, label]) => (
            <Link
              className={key === active ? "active" : ""}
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
              <span className="nav-dot" aria-hidden="true" />
              <span className="nav-label">{label}</span>
            </Link>
          ))}
        </nav>
      </aside>
      {collapsed && (
        <button
          className="sidebar-reopen"
          onClick={() => setCollapsed(false)}
          aria-label="Open sidebar"
        >
          <PanelLeft size={18} />
        </button>
      )}
    </>
  );
}
