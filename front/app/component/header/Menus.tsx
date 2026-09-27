'use client'

import { useToggleStore } from "@/app/lib/zustand/useToggleStore";
import clsx from "clsx";
import { ChevronRight } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";

const menus = [
  { href: "/", name: "Timeline" },
  { href: "graph", name: "Graph" },
  { href: "works", name: "Works" },
  { href: "fonts", name: "Fonts" },
  { href: "photobook", name: "Photobook" },
  { href: "map", name: "Map" },
];

function getRootPath(pathname: string) {
  return pathname.split("/").filter(Boolean)[0] ?? "";
}

function getNormalizedHref(href: string) {
  return href === "/" ? "" : href;
}

function getMenuHref(href: string) {
  return href === "/" ? "/" : `/${href}`;
}

export default function Menus() {
  const pathname = usePathname();
  const rootPath = getRootPath(pathname);
  const initializeToggles = useToggleStore((state) => state.initializeToggles);
  const isEnabled = useToggleStore((state) => state.toggles.noteInspector);
  const [isMobileOpen, setIsMobileOpen] = useState(false);
  const [isMounted, setIsMounted] = useState(false);

  useEffect(() => {
    initializeToggles();
    setIsMounted(true);
  }, [initializeToggles]);

  useEffect(() => {
    setIsMobileOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!isMobileOpen) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setIsMobileOpen(false);
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [isMobileOpen]);

  return (
    <>
      <div
        className={clsx(
          isEnabled ? "md:left-72" : "md:left-30",
          "absolute left-14 top-2 text-text-900 transition-[left] duration-200 ease-[cubic-bezier(0.75,0.05,0.45,0.95)]"
        )}
      >
        <button
          type="button"
          aria-expanded={isMobileOpen}
          aria-controls="mobile-main-menu"
          className="flex h-8 items-center gap-1 text-sm md:hidden"
          onClick={() => setIsMobileOpen(true)}
        >
          <ChevronRight className="h-4 w-4" aria-hidden="true" />
          <span>solmi.wiki</span>
        </button>

        <div
          className="group relative hidden md:block"
          onMouseLeave={(event) => {
            const activeElement = document.activeElement;

            if (
              activeElement instanceof HTMLElement &&
              event.currentTarget.contains(activeElement)
            ) {
              activeElement.blur();
            }
          }}
        >
          <div className="flex h-8 items-center gap-1 text-xs">
            <ChevronRight
              className="h-3.5 w-3.5 transition-transform duration-200 group-hover:rotate-90"
              aria-hidden="true"
            />
            <span>solmi.wiki</span>
          </div>

          <nav
            aria-label="메인 메뉴"
            className="pointer-events-none absolute left-0 top-full flex min-w-full -translate-y-1 flex-col items-start gap-1 opacity-0 transition-[opacity,transform] group-hover:pointer-events-auto group-hover:opacity-100 group-focus-within:pointer-events-auto group-focus-within:opacity-100"
          >
            {menus.map((menu) => (
              <MenuLink
                key={menu.href}
                href={menu.href}
                name={menu.name}
                rootPath={rootPath}
              />
            ))}
          </nav>
        </div>
      </div>

      {isMounted &&
        createPortal(
          <div
            inert={!isMobileOpen}
            className={clsx(
              "fixed inset-0 z-[80] transition-opacity duration-300 md:hidden",
              isMobileOpen
                ? "pointer-events-auto opacity-100"
                : "pointer-events-none opacity-0"
            )}
          >
            <button
              type="button"
              aria-label="메뉴 닫기"
              className="absolute inset-0 bg-background/80 backdrop-blur-lg"
              onClick={() => setIsMobileOpen(false)}
            />

            <div className="absolute left-14 top-2 text-text-900">
              <button
                type="button"
                className="flex h-8 items-center gap-1 text-sm"
                onClick={() => setIsMobileOpen(false)}
              >
                <ChevronRight
                  className={clsx(
                    "h-4 w-4 transition-transform duration-300",
                    isMobileOpen && "rotate-90"
                  )}
                  aria-hidden="true"
                />
                <span>solmi.wiki</span>
              </button>

              <nav
                id="mobile-main-menu"
                aria-label="메인 메뉴"
                className={clsx(
                  "flex flex-col items-start gap-2 text-base font-medium transition-[opacity,transform] duration-300",
                  isMobileOpen
                    ? "translate-y-0 opacity-100"
                    : "-translate-y-2 opacity-0"
                )}
              >
                {menus.map((menu) => (
                  <MenuLink
                    key={menu.href}
                    href={menu.href}
                    name={menu.name}
                    rootPath={rootPath}
                    mobile
                  />
                ))}
              </nav>
            </div>
          </div>,
          document.body
        )}
    </>
  );
}

function MenuLink({
  href,
  name,
  rootPath,
  mobile = false,
}: {
  href: string;
  name: string;
  rootPath: string;
  mobile?: boolean;
}) {
  const isActive = rootPath === getNormalizedHref(href);

  return (
    <Link
      href={getMenuHref(href)}
      aria-current={isActive ? "page" : undefined}
      className={clsx(
        "whitespace-nowrap rounded-sm transition-colors duration-200 bg-background drop-shadow-sm px-2 py-1 hover:bg-button-100 first-of-type:mt-2",
        mobile ? "text-base" : "text-sm",
        isActive && "bg-button-100"
      )}
    >
      {name}
    </Link>
  );
}
