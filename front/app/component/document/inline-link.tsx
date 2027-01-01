import { LinkNode } from "@/app/lib/type";
import Link from "next/link";
import InlineText from "./inline-text";

export default function InlineLink({
  link,
}: {
  link: LinkNode;
}) {
  return (
    <span>
      <Link
        href={`${link.href}`}
        target="_blank"
        className="underline underline-offset-[0.35rem] decoration-1 text-text-800/80 decoration-text-600 hover:text-text-700 transition-colors duration-300"
      >
        {link.children?.map((child, idx) => 
          <InlineText key={idx} text={child} />
        )}
      </Link>
    </span>
  )
}