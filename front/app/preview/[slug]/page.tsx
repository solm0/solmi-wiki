import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { loadPublicPost, loadPublicPosts } from '@/app/lib/public-data';
import PreviewContent from '@/app/component/PreviewContent';

export function generateStaticParams() {
  return loadPublicPosts().map((post) => ({ slug: post.id }));
}

export default async function PreviewPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const post = loadPublicPost(slug);
  if (!post) notFound();
  return <Suspense><PreviewContent post={post} /></Suspense>;
}
