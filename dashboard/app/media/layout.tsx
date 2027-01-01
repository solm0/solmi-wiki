"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Sidebar } from "../components/sidebar";
import { useMissingMedia } from "../components/missing-media";
import { focusRing } from "../components/ui";

export default function MediaLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const current = usePathname();
  const { report } = useMissingMedia();
  const issues = report.files.filter((file) => file.uses.length).length;
  return (
    <div className="grid h-dvh grid-cols-[auto_minmax(0,1fr)] overflow-hidden">
      <Sidebar active="media" />
      <section className="grid min-h-0 min-w-0 grid-rows-[4rem_minmax(0,1fr)]">
        <header className="flex items-center gap-6 border-b border-[#dfe2e5] px-8 text-[#71808a] max-md:pl-16 max-md:pr-1">
          <span className="max-md:hidden">Media</span>
          <nav aria-label="Media sections" className="flex gap-1">
            {[
              ["/media", "Library"],
              ["/media/photobook", "Photobook"],
              ["/media/issues", issues ? "Issues (" + issues + ")" : "Issues"],
            ].map(([href, title]) => (
              <Link
                key={href}
                href={href}
                aria-current={current === href ? "page" : undefined}
                className={
                  focusRing +
                  " rounded-[.45rem] px-3 py-2 text-sm hover:bg-[#e9f8f1] aria-[current=page]:bg-[#e9f8f1] aria-[current=page]:text-[#057249]"
                }
              >
                {title}
              </Link>
            ))}
          </nav>
        </header>
        {children}
      </section>
    </div>
  );
}
