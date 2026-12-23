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
import { usePathname, useSearchParams } from "next/navigation";
import filterPosts from "../../lib/filter-posts";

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
  const initializeToggles = useToggleStore((s) => s.initializeToggles);
  const [loadedPosts, setLoadedPosts] = useState<Post[]>(posts ?? []);
  const [loadedTags, setLoadedTags] = useState<Tag[]>(tags ?? []);
  const [loadedKwByTag, setLoadedKwByTag] = useState<KeywordsByTag>(kwByTag ?? {});

  useEffect(() => {
    initializeToggles();
  }, [initializeToggles]);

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
  const swipeStartRef = useRef<{ x: number; y: number } | null>(null);

  const pathname = usePathname();
  const searchParams = useSearchParams();
  const tag = searchParams.get("tag");
  const keywords = searchParams.getAll("keyword");
  const hasActiveFilters = Boolean(tag || keywords.length > 0);
  const hasInspectorBackground = pathname === "/map" || pathname === "/photobook";

  useEffect(() => {
    if (hasInspectorBackground) {
      setIsEnabled('noteInspector', false);
    }
  }, [hasInspectorBackground, setIsEnabled]);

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

  return (
    <>
      {/* 배경 */}
      {isEnabled &&
        <div
          className='fixed top-0 left-0 w-screen h-screen z-60 opacity-50 bg-text-600 block md:hidden'
          onClick={() => setIsEnabled('noteInspector', false)}
        ></div>
      }

      <section
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
        className={clsx(
        "absolute md:relative left-0 md:left-auto z-70 pointer-events-none h-full flex-col mt-0 md:mt-10 items-start text-xs transition-[transform, opacity,width,margin,padding] duration-200 ease-[cubic-bezier(0.75,0.05,0.45,0.95)] gap-8",
        isEnabled ? 'w-90 md:w-64 md:mr-7 shadow-2xl md:shadow-none translate-x-0 opacity-100 pointer-events-auto flex pl-4 md:pl-5' : 'w-0 -translate-x-88 opacity-0 pointer-events-none flex',
        hasInspectorBackground ? 'bg-background rounded-sm' : 'bg-background md:bg-transparent'
      )}>

        {/* 필터링 */}
        <div
          onTouchStart={handleTouchStart}
          onTouchEnd={handleTouchEnd}
          className="w-full min-h-full flex-1 flex flex-col gap-6 pt-7 md:pt-5 pointer-events-auto overflow-y-scroll overflow-x-hidden pl-1"
        >
          <InspectSearch />
          
          <FilterComponents>
            <InspectTag tags={loadedTags} />
          </FilterComponents>

          <FilterComponents>
            <InspectKeyword kwByTag={loadedKwByTag} />
          </FilterComponents>


          {/* 결과 */}
          {hasActiveFilters && (
            <div className='flex flex-col gap-1 w-full overflow-hidden items-start select-none pb-8'>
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
    </>
  )
}
