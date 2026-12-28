'use client';

import { useEffect } from 'react';
import { Post } from '../lib/type';
import { maruburi, maruburi_bold } from '../lib/localfont';
import Content from './content';

export default function PreviewContent({ post }: { post: Post }) {
  useEffect(() => {
    const frame = requestAnimationFrame(() => requestAnimationFrame(() => {
      const id = decodeURIComponent(window.location.hash.slice(1));
      if (id) document.getElementById(id)?.scrollIntoView({ block: 'start' });
      window.parent.postMessage({ type: 'solmi-preview-ready' }, window.location.origin);
    }));
    return () => cancelAnimationFrame(frame);
  }, [post.id]);
  return <article className={`${maruburi.className} px-5 py-14 leading-[2em] font-serif text-text-900`}>
    <h1 className={`${maruburi_bold.className} mb-12 text-3xl leading-[1.5em]`}>{post.title}</h1>
    {post.content && <Content post={post.content.document} places={post.places} muteMedia preview />}
  </article>;
}
