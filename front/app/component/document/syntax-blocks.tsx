"use client";

import { useEffect, useId, useState } from "react";

export function Mermaid({ source }: { source: string }) {
  const id = useId().replace(/:/g, "");
  const [svg, setSvg] = useState("");

  useEffect(() => {
    let active = true;
    if (!source.trim()) { setSvg(""); return; }
    import("mermaid").then(({ default: mermaid }) => {
      mermaid.initialize({ startOnLoad: false, securityLevel: "strict" });
      return mermaid.render(`mermaid-${id}`, source);
    }).then(({ svg }) => { if (active) setSvg(svg); }).catch(() => { if (active) setSvg(""); });
    return () => { active = false; };
  }, [id, source]);

  return <div className="w-full overflow-auto rounded-sm bg-button-100/40 p-4 [&>svg]:mx-auto [&>svg]:block" dangerouslySetInnerHTML={{ __html: svg }} />;
}

export function Latex({ source }: { source: string }) {
  const [html, setHtml] = useState("");

  useEffect(() => {
    let active = true;
    if (!source.trim()) { setHtml(""); return; }
    import("katex").then(({ default: katex }) => {
      if (active) setHtml(katex.renderToString(source, { displayMode: true, throwOnError: false }));
    });
    return () => { active = false; };
  }, [source]);

  return <div className="w-full overflow-auto bg-transparent" dangerouslySetInnerHTML={{ __html: html }} />;
}
