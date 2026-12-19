'use client'

import dynamic from "next/dynamic";
import { Graph, GraphEdge, GraphPost } from "@/app/lib/type";
import { useEffect, useState } from "react";
import generateGlobalGraph from "@/app/lib/generate-global-graph";
import { useSearchParams } from "next/navigation";
import filterPosts from "@/app/lib/filter-posts";

export default function GlobalGraphRenderer() {
  // set graph
  const [graph, setGraph] = useState<Graph>({ nodes: [], links: [] });
  const [posts, setPosts] = useState<GraphPost[]>([]);
  const [edges, setEdges] = useState<GraphEdge[]>([]);
  useEffect(() => {
    async function loadGraphPosts() {
      const [postsResponse, edgesResponse] = await Promise.all([
        fetch('/data/graph-posts.json'),
        fetch('/data/graph-edges.json'),
      ]);
      if (!postsResponse.ok || !edgesResponse.ok) throw new Error('Unable to load graph data.');
      const [graphPosts, graphEdges]: [GraphPost[], GraphEdge[]] = await Promise.all([postsResponse.json(), edgesResponse.json()]);
      setPosts(graphPosts);
      setEdges(graphEdges);
    }

    loadGraphPosts().catch(console.error);
  }, []);

  useEffect(() => {
    if (posts.length === 0) return;
    const nextGraph: Graph = { nodes: [], links: [] };
    generateGlobalGraph(posts, edges, nextGraph);
    setGraph(nextGraph);
  }, [posts, edges]);

  // filter
  const searchParams = useSearchParams();
  const newParams = new URLSearchParams(searchParams.toString());
  const tag = newParams.get("tag");
  const search = newParams.get("search");
  const keywords = newParams.getAll("keyword");

  const filteredPosts = filterPosts({
    posts: posts,
    tag: tag,
    search: search,
    keywords: keywords,
  })

  const DynamicGlobalGraph = dynamic(() => import('./graph-global'), {ssr: false});

  return (
      <DynamicGlobalGraph graphData={graph} filteredData={filteredPosts} />
  )
}
