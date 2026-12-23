import { BlockquoteNode } from "@/app/lib/type";
import Paragraph from "./paragraph";
import Ul from "./ul";
import Ol from "./ol";

export default function Blockquote({
  quote,
}: {
  quote: BlockquoteNode;
}) {
  return (
    <blockquote className="text-sm leading-[1.75em] border-l-3 border-button-100 px-3 my-3 py-1 text-text-800 flex flex-col gap-[1.2em] max-w-[40em] ml-7">
      {quote.children.map((child, idx) => {
        if (child.type === 'paragraph') return <Paragraph key={idx} p={child} />;
        if (child.type === 'divider') return <hr key={idx} className="border-t text-text-600" />;
        if (child.type === 'unordered-list') return <Ul key={idx} ul={child} />;
        if (child.type === 'ordered-list') return <Ol key={idx} ol={child} />;
        return null;
      })}
    </blockquote>
  )
}
