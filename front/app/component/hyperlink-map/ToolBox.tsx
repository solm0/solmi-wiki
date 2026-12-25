'use client';

import { Suspense, useEffect, useRef, useState } from 'react';
import { Ellipsis } from 'lucide-react';
import { useToggleStore } from '@/app/lib/zustand/useToggleStore';
import { pretendard } from '@/app/lib/localfont';
import type { Post } from '@/app/lib/type';
import ContentModal from '../atoms/content-modal';
import GraphController from './graph-controller';
import LocalMapController from '../map/LocalMapController';
import Toc from '../toc';

function ToolBoxContent({ post }: { post: Post }) {
  const toolClass = 'bg-background flex flex-col gap-1 w-full md:max-w-[30rem] h-auto items-start select-none pointer-events-auto';
  return (
    <div className={`${pretendard.className} flex min-h-0 w-full flex-col text-sm text-text-900`}>
      <div className="py-16 pt-15 scrollbar-hide flex min-h-0 w-full flex-col gap-7 overflow-y-auto overflow-x-hidden">
        {post.places && post.places.length > 0 && <div className={toolClass}><LocalMapController /></div>}
        <div className={toolClass}><Suspense><GraphController postId={post.id} /></Suspense></div>
        <div className={toolClass}><Suspense><Toc post={post} /></Suspense></div>
      </div>
    </div>
  );
}

export default function ToolBox({ post }: { post?: Post }) {
  const anchorRef = useRef<HTMLDivElement>(null);
  const asideRef = useRef<HTMLElement>(null);
  const [wide, setWide] = useState(true);
  const isOpen = useToggleStore((state) => state.toggles.toolBox);
  const setToggle = useToggleStore((state) => state.setToggle);
  useEffect(() => {
    const shell = anchorRef.current?.closest('.main-content-shell');
    if (!shell || !post) return;
    const update = () => {
      if (asideRef.current) setWide(getComputedStyle(asideRef.current).display !== 'none');
    };
    const observer = new ResizeObserver(update);
    observer.observe(shell);
    update();
    return () => observer.disconnect();
  }, [post]);

  if (!post) return null;
  return (
    <div ref={anchorRef} className="contents">
      <aside ref={asideRef} className="note-toolbox-aside h-[calc(100%-1.5rem)] w-76 shrink-0 flex-col overflow-hidden">
        {wide && <ToolBoxContent post={post} />}
      </aside>
      <button
        type="button"
        aria-label="도구 상자 열기"
        onClick={() => setToggle('toolBox', true)}
        className="note-toolbox-trigger fixed right-14 top-4 md:top-5 z-60 grid size-6 place-items-center text-text-900 hover:text-text-700 transition-colors"
      >
        <Ellipsis size={18} />
      </button>

      {!wide && isOpen && 
        <ContentModal label="도구 상자" onClose={() => setToggle('toolBox', false)}>
          <div className="flex min-h-0 flex-1 overflow-hidden px-6 md:p-4">
            <ToolBoxContent post={post} />
          </div>
        </ContentModal>}
    </div>
  );
}
