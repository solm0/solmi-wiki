'use client'

import InspectTag from './inspect-tag';
import InspectSearch from './inspect-search';
import InspectKeyword from './inspect-keyword';
import { useEffect, useRef, useState } from 'react';
import clsx from 'clsx';
import { useToggleStore } from '../../lib/zustand/useToggleStore';
import { Tag, KeywordsByTag, Post } from '../../lib/type';
import GenerateChron from "../../lib/gererate-chron";
import InspectResultList from "./inspect-result-list";
import { useSearchParams } from "next/navigation";
import filterPosts from "../../lib/filter-posts";
import { PanelLeft } from 'lucide-react';
import { maruburi_bold } from '@/app/lib/localfont';
import ContentModal from '../atoms/content-modal';
import Menus from '../header/Menus';

export function FilterComponents({
  children
}: {
  children: React.ReactNode
}) {
  return (
    <div className='flex flex-col gap-1 w-full items-start select-none'>
      {children}
    </div>
  )
}

export default function Inspector({
  posts,
  tags,
  kwByTag
}: {
  posts?: Post[];
  tags?: Tag[];
  kwByTag?: KeywordsByTag;
}) {
  const [loadedPosts, setLoadedPosts] = useState<Post[]>(posts ?? []);
  const [loadedTags, setLoadedTags] = useState<Tag[]>(tags ?? []);
  const [loadedKwByTag, setLoadedKwByTag] = useState<KeywordsByTag>(kwByTag ?? {});

  useEffect(() => {
    if (posts && tags && kwByTag) return;

    async function loadInspectorData() {
      const summaries = await (await fetch('/data/posts-index.json')).json() as Array<Post & { tag?: Tag | null }>;
      const nextPosts = summaries.map((post) => ({ ...post, tags: (post.tag ?? undefined) as Tag, status: 'published' as const, chron: {} }));
      const tagsById = new Map<string, Tag>();
      const keywordCounts = new Map<string, Map<string, number>>();
      for (const post of nextPosts) {
        if (post.tags) {
          const tag = tagsById.get(post.tags.id) ?? { ...post.tags, posts: [] };
          tag.posts.push(post);
          tagsById.set(tag.id, tag);
        }
        for (const group of ['전체', post.tags?.name].filter((value): value is string => Boolean(value))) {
          const counts = keywordCounts.get(group) ?? new Map<string, number>();
          for (const keyword of post.keywords ?? []) counts.set(keyword.name, (counts.get(keyword.name) ?? 0) + 1);
          keywordCounts.set(group, counts);
        }
      }
      setLoadedPosts(nextPosts);
      setLoadedTags([...tagsById.values()]);
      setLoadedKwByTag(Object.fromEntries([...keywordCounts].map(([group, counts]) => [group, [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 15).map(([keyword]) => keyword)])));
    }

    loadInspectorData().catch(console.error);
  }, [posts, tags, kwByTag]);

  const isEnabled = useToggleStore((s) => s.toggles['noteInspector']);
  const setIsEnabled = useToggleStore((s) => s.setToggle);
  const [isMobile, setIsMobile] = useState(false);
  const swipeStartRef = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    const storageKey = 'note-inspector-open';
    try {
      const saved = window.localStorage.getItem(storageKey);
      if (saved === 'true' || saved === 'false') setIsEnabled('noteInspector', saved === 'true');
      else if (window.matchMedia('(max-width: 767px)').matches) setIsEnabled('noteInspector', false);
    } catch {
      if (window.matchMedia('(max-width: 767px)').matches) setIsEnabled('noteInspector', false);
    }
    const unsubscribe = useToggleStore.subscribe((state, previous) => {
      if (state.toggles.noteInspector === previous.toggles.noteInspector) return;
      try { window.localStorage.setItem(storageKey, String(state.toggles.noteInspector)); } catch { /* Storage may be unavailable. */ }
    });
    return unsubscribe;
  }, [setIsEnabled]);

  useEffect(() => {
    const media = window.matchMedia('(max-width: 767px)');
    const update = () => setIsMobile(media.matches);
    const onChange = (event: MediaQueryListEvent) => {
      setIsMobile(event.matches);
      if (event.matches) setIsEnabled('noteInspector', false);
    };
    if (media.matches) setIsEnabled('noteInspector', false);
    update();
    media.addEventListener('change', onChange);
    return () => media.removeEventListener('change', onChange);
  }, []);

  const searchParams = useSearchParams();
  const tag = searchParams.get("tag");
  const keywords = searchParams.getAll("keyword");
  const hasActiveFilters = Boolean(tag || keywords.length > 0);

  const filteredPosts = filterPosts({ posts: GenerateChron(loadedPosts), tag, search: null, keywords });
  const finalPosts = filteredPosts;

  const handleTouchStart = (e: React.TouchEvent<HTMLElement>) => {
    const touch = e.touches[0];
    swipeStartRef.current = {
      x: touch.clientX,
      y: touch.clientY,
    };
  };

  const handleTouchEnd = (e: React.TouchEvent<HTMLElement>) => {
    const start = swipeStartRef.current;
    const touch = e.changedTouches[0];

    swipeStartRef.current = null;

    if (!start || window.innerWidth >= 768) return;

    const deltaX = touch.clientX - start.x;
    const deltaY = touch.clientY - start.y;

    if (Math.abs(deltaX) < 56) return;
    if (Math.abs(deltaX) <= Math.abs(deltaY) * 1.2) return;
    if (deltaX < 0) {
      setIsEnabled('noteInspector', false);
    }
  };

  const panel = (
      <section
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
        className={clsx(
        'flex flex-col items-start gap-7 overflow-hidden text-xs',
        isMobile ? 'h-full w-full px-6 pt-6' : 'relative z-70 hidden md:flex shrink-0 pl-5 pt-5 transition-[width,margin] duration-200 ease-[cubic-bezier(0.75,0.05,0.45,0.95)]',
        !isMobile && (isEnabled ? 'w-64 mr-7' : 'w-14'),
      )}>

        <div className="flex h-6 w-full shrink-0 items-center justify-between gap-2">
          <p aria-hidden={!isEnabled} className={clsx(maruburi_bold.className, `overflow-hidden whitespace-nowrap text-xl font-bold text-text-950 transition-[opacity,visibility] duration-200`, isEnabled ? 'opacity-100' : 'opacity-0 hidden')}>
            <span className={`${maruburi_bold.className}`}>min3rd</span>
          </p>
          {!isMobile && <button type="button" aria-label={isEnabled ? '노트 탐색기 닫기' : '노트 탐색기 열기'} aria-expanded={isEnabled} onClick={() => setIsEnabled('noteInspector', !isEnabled)} className="pb-0.5 text-text-900 transition-colors hover:text-text-700">
            <PanelLeft size={15} />
          </button>}
        </div>

        {/* 필터링 */}
        <div
          inert={!isEnabled}
          aria-hidden={!isEnabled}
          onTouchStart={handleTouchStart}
          onTouchEnd={handleTouchEnd}
          className={clsx("w-full min-h-0 flex-1 flex flex-col gap-6 overflow-y-auto overflow-x-hidden transition-[opacity,visibility] duration-200", isEnabled ? 'visible opacity-100' : 'invisible opacity-0 [transition-delay:0s,200ms]')}
        >
          <Menus onNavigate={() => { if (isMobile) setIsEnabled('noteInspector', false); }} />
          <InspectSearch />
          
          <FilterComponents>
            <InspectTag tags={loadedTags} />
          </FilterComponents>

          <FilterComponents>
            <InspectKeyword kwByTag={loadedKwByTag} />
          </FilterComponents>


          {/* 결과 */}
          {hasActiveFilters && (
            <div className='flex flex-col gap-1 w-full overflow-hidden items-start select-none'>
              <label
                className='flex items-center gap-2 text-text-700'
              >
                {finalPosts.length} results
              </label>
                <div
                  className="relative flex w-full flex-col gap-2 overflow-hidden"
                  onClick={() => {
                    if (window.innerWidth < 768) {
                      setIsEnabled('noteInspector', false)
                    }
                  }}
                >
                  <InspectResultList posts={finalPosts} />
                </div>
            </div>
          )}
        </div>
      </section>
  );
  return isMobile ? <>
    <button type="button" aria-label="노트 탐색기 열기" aria-expanded={isEnabled} onClick={() => setIsEnabled('noteInspector', true)} className="absolute left-4 top-4 w-6 h-6 place-items-center z-70 text-text-900 hover:text-text-700"><PanelLeft size={15} /></button>
    {isEnabled && <ContentModal label="노트 탐색기" onClose={() => setIsEnabled('noteInspector', false)}>{panel}</ContentModal>}
  </> : panel;
}
