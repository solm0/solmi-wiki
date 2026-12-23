'use client'

import clsx from 'clsx';
import { usePathname, useSearchParams, useRouter } from 'next/navigation';
import { Tag } from '@/app/lib/type';

export default function InspectTag({
  tags,
  forceActive = false,
}: {
  tags: Tag[];
  forceActive?: boolean;
}) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const router = useRouter();

  const currentTag = searchParams.get("tag");

  const handleClick = (clickedTag: string) => {
    const newParams = new URLSearchParams(searchParams.toString());

    if (clickedTag === currentTag) {
      newParams.delete("tag");
      router.push(`${pathname}?${newParams.toString()}`);
    } else {
      newParams.set("tag", clickedTag);
      router.push(`${pathname}?${newParams.toString()}`);
    }
  }

  return (
    <div
      className='relative h-auto w-auto flex flex-wrap gap-x-1 gap-y-0 pointer-events-auto'
    >
      {tags.map((tag, idx) => (
        <div
          key={idx}
          id={tag.name}
          className={clsx(
            'relative h-[2.2em] flex items-center gap-px justify-center transition-colors px-3 rounded-full font-medium text-text-900',
            forceActive || currentTag === tag.name ? 'bg-green-500/40' : 'bg-button-100 hover:bg-green-500/40',
          )}
          onClick={() => handleClick(tag.name)}
        >
          <span>#</span>
          <label
            htmlFor={`${tag.name}-input`}
            
          >
            {tag.name}
          </label>
          <input
            id={`${tag.name}-input`}
            type='radio'
            value={tag.name}
            className='opacity-0 hidden'
          />
        </div>
      ))}
    </div>
  )
}
