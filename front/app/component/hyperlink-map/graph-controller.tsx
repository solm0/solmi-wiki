'use client'

import { ChevronLeft, Expand } from 'lucide-react';
import { Graph, GraphEdge, GraphPost } from '@/app/lib/type';
import { useState, useEffect } from 'react';
import GraphRenderer from './graph-renderer';
import clsx from 'clsx';
import expandGraphToDepth from '@/app/lib/expand-graph-to-depth';
import { useSearchParams, useRouter, usePathname } from 'next/navigation';
import Link from 'next/link';

export function ControllerButton({
  role,
  icon,
  onClick,
  depth,
}: {
  role: string,
  icon: React.ReactNode;
  onClick?: () => void;
  depth?: number;
 }) {
  const disabled =
    (role === 'inc' && depth && depth >= 3 ? true : false) ||
    (role === 'dec' && depth && depth <= 1 ? true : false);
  
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      className={clsx(
        "hover:text-text-700 transition-filter duration-300 backdrop-blur-sm",
        disabled ? 'pointer-events-none text-text-600' : 'pointer-events-auto text-text-800',
      )}
    >
      {icon}
    </button>
  )
}

export default function GraphController({
  postId,
}: {
  postId: string;
}) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const router = useRouter();

  const [depth, setDepth] = useState(1);
  const [graph, setGraph] = useState<Graph>({ nodes: [], links: [] });
  const [postsById, setPostsById] = useState<Record<string, GraphPost>>({});
  const [edges, setEdges] = useState<GraphEdge[]>([]);

  const handleDepthChange = async (newDepth: number) => {
    if (!postId) return;
    const newGraph: Graph = { nodes: [], links: [] };
    await expandGraphToDepth(postId, postsById, edges, newDepth, newGraph);
    setGraph(newGraph);
    setDepth(newDepth);
  };

  useEffect(() => {
    async function loadGraphPosts() {
      const [postsResponse, edgesResponse] = await Promise.all([
        fetch('/data/graph-posts.json'),
        fetch('/data/graph-edges.json'),
      ]);
      if (!postsResponse.ok || !edgesResponse.ok) throw new Error('Unable to load graph data.');
      const [posts, graphEdges]: [GraphPost[], GraphEdge[]] = await Promise.all([postsResponse.json(), edgesResponse.json()]);
      const nextPostsById = Object.fromEntries(posts.map((graphPost) => [graphPost.id, graphPost]));
      setPostsById(nextPostsById);
      setEdges(graphEdges);
    }

    loadGraphPosts().catch(console.error);
  }, []);

  useEffect(() => {
    if (postId && Object.keys(postsById).length > 0) {
      handleDepthChange(depth);
    }
  }, [postId, postsById, edges]);

  return (
    <div className='flex flex-col gap-1 w-full h-auto'>
      <div className="w-full h-full border text-text-800 border-text-600 flex items-center justify-center rounded-sm relative bg-background/70">
        <GraphRenderer data={graph} />
        <Link
          href={'/graph'}
          className="absolute bottom-1.5 z-10 right-1.5 px-2 py-2 rounded-sm bg-button-100/10 backdrop-blur-2xl hover:bg-button-100/50 transition-filter duration-300"
        >
          <Expand size={13}/>
        </Link>

        <div className="absolute bottom-3 left-1.5 flex gap-1 items-center">
          <ControllerButton
            role='dec'
            icon={<ChevronLeft size={14} />}
            onClick={() => handleDepthChange(depth - 1)}
            depth={depth}
          />
          <p className="px-2 text-xs">{depth}</p>
          <ControllerButton
            role='inc'
            icon={<ChevronLeft size={14} className="-scale-x-100" />}
            onClick={() => handleDepthChange(depth + 1)}
            depth={depth}
          />
        </div>
      </div>
    </div>
  )
}
