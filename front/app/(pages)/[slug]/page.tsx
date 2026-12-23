import Note from '@/app/component/note';
import { Suspense } from 'react';
import { notFound } from 'next/navigation';
import ToolBox from '@/app/component/hyperlink-map/ToolBox';
import NoteScrollContainer from '@/app/component/layout/NoteScrollContainer';
import { loadPublicPost, loadPublicPosts } from '@/app/lib/public-data';

export async function generateMetadata({
  params
}: {
  params: Promise<{ slug: string }>
}) {
  const { slug } = await params;
  if (!slug) throw new Error("Missing ID param");

  const post = loadPublicPost(slug);

  return {
    title: `${post?.title} | solmi.wiki`,
    description: `${post?.title}`,
  };
}

export async function generateStaticParams() {
  return loadPublicPosts().map((post) => ({ slug: post.id }));
}

export default async function Page({
  params,
}: {
  params: Promise<{ slug: string }>
}) {
  const { slug } = await params;
  if (!slug) throw new Error("Missing ID param");

  const post = loadPublicPost(slug);
  if (!post) {
    return notFound();
  }
  return (
    <>
      <NoteScrollContainer>
        {/* 본문 */}
        <Suspense>
          <Note post={post} />
        </Suspense>
      </NoteScrollContainer>

      {/* 오른쪽 사이드바 */}
      <ToolBox post={post} />
    </>
  )
}
