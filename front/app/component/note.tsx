'use client'

import clsx from "clsx";
import { Post } from "../lib/type";
import Content from '@/app/component/content';
import Disclaimer from '@/app/component/disclaimer';
import Footer from '@/app/component/footer';
import Metadata from '@/app/component/metadata';
import { maruburi, maruburi_bold } from '@/app/lib/localfont';
import { useEffect, useRef, useState } from "react";
import ParentChildOutline from "./parent-child-outline";
import ParentChildPager from "./parent-child-pager";
import { useClickedPlace } from "../lib/zustand/useClickedPlace";
import { useToggleStore } from "../lib/zustand/useToggleStore";
import TagButton from "./atoms/tag-button";
import { ParentChildIndex, PostLinkSummary } from "../lib/type";

export default function Note({
  post,
}: {
  post: Post;
}) {
  const headRef = useRef<HTMLDivElement>(null);
  const [relationshipIndex, setRelationshipIndex] = useState<{
    childrenByParent: ParentChildIndex;
    parentByChild: ParentChildIndex;
  }>({ childrenByParent: {}, parentByChild: {} });

  useEffect(() => {
    Promise.all([
      fetch('/data/parent-child-children.json'),
      fetch('/data/parent-child-parents.json'),
    ])
      .then(async ([outgoingResponse, incomingResponse]) => {
        if (!outgoingResponse.ok || !incomingResponse.ok) return;
        const [childrenByParent, parentByChild]: [ParentChildIndex, ParentChildIndex] = await Promise.all([
          outgoingResponse.json(),
          incomingResponse.json(),
        ]);
        setRelationshipIndex({ childrenByParent, parentByChild });
      })
      .catch(() => {});
  }, []);

  const children: PostLinkSummary[] = relationshipIndex.childrenByParent[post.id] ?? [];
  const parentEntries: PostLinkSummary[] = relationshipIndex.parentByChild[post.id] ?? [];
  const parent = parentEntries[0] ?? null;
  const parentLinks: PostLinkSummary[] = parent
    ? relationshipIndex.childrenByParent[parent.id] ?? []
    : [];

  const ParentChildLinks = () => {
    if (children.length > 0) {   // 부모노트일 경우
      return (<ParentChildOutline id={post.id} children={children} parent={post} />);
    } else if (parent) {             // 자식노트일 경우
      return (<ParentChildOutline id={post.id} children={parentLinks} parent={parent} />)
    } else return;
  }

  const generateSequence = () => {
    let prev = null;
    let next = null;
    let isFirstChild = false;

    if (children.length > 0) {

      // 부모 노트일 경우
      const sorted = [...children].sort(
        (a, b) => (a.order ?? 0) - (b.order ?? 0)
      );
      next = sorted[0];

    } else if (parent) {

      // 부모 노트가 아니며 부모가 있을 경우
      const siblingLinks = [...parentLinks]
        .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
      const currentIndex = siblingLinks.findIndex(p => p.id === post.id);

      prev = siblingLinks[currentIndex-1] ?? null;
      next = siblingLinks[currentIndex+1] ?? null;

      // 첫 번째 자식 노트일 경우
      if (prev === null) {
        prev = parent;
        isFirstChild = true;
      }
    }
    return { prev, next, isFirstChild };
  };

  const { prev, next, isFirstChild } = generateSequence();

  const fromMapPage = useClickedPlace(s => s.fromMapPage);
  const setFromMapPage = useClickedPlace(s => s.setFromMapPage);

  if (fromMapPage) {
    const placePlaceholder = document.getElementById(`placeholder-${fromMapPage}`) ?? document.querySelector(`[data-place-id="${CSS.escape(fromMapPage)}"]`);
    if (!placePlaceholder) return;

    placePlaceholder.scrollIntoView({
      behavior: 'smooth',
      block: 'nearest'
    })

    setFromMapPage(null);
  }
  const isInspectorOpen = useToggleStore((s) => s.toggles['noteInspector']);
  
  return (
    <article
      className={clsx(
        maruburi.className,
        "flex flex-col gap-12 w-full leading-[2em] font-serif pl-4",
        isInspectorOpen ? "md:pl-3" : "md:pl-32",
      )}
    >
      <div className="relative h-auto w-auto">
        
        <h1
          ref={headRef}
          className={`leading-[1.5em] text-3xl md:text-4xl text-text-950 ${maruburi_bold.className} max-w-[25em] break-keep pr-4`}
        >
          {post?.title}
          {post.tags && <TagButton tagname={post.tags.name} />}
        </h1>
      </div>

      <div
        className={`
          flex flex-col gap-2 max-w-[47em]
        `}
      >
        <ParentChildLinks />
        <Metadata post={post} />
        {post.disclaimerOn && <Disclaimer />}
      </div>
      
      <div className="flex flex-col w-full">
        {post.status === 'draft'
          ? <p>공개되지 않은 노트입니다.</p>
          : post.content && (
            <Content
              post={post.content.document}
              places={post.places}
              muteMedia={post.muteMedia}
            />
          )
        }
      </div>

      {(parentEntries.length || children.length > 0) &&
        <div className={`max-w-[47em]`}>
          <ParentChildPager isFirstChild={isFirstChild} prev={prev} next={next} />
        </div>
      }

      <div className={`max-w-[47em]`}>
        <Footer />
      </div>
    </article>
  )
}
