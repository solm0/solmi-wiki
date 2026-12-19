import { Graph, GraphEdge, GraphPost } from "./type";

export function addNodeIfNotExists(graph: Graph, node: { id: string; title: string; depth: number; }) {
  if (!graph.nodes.find((n) => n.id === node.id)) {
    graph.nodes.push(node);
  }
}

export function addLinkIfNotExists(graph: Graph, link: { source: string; target: string; types?: ('internalLink' | 'parentChildLink')[] }) {
  if (!graph.links.find((l) =>
    ((l.source === link.source) && (l.target === link.target))
    || ((l.source === link.target) && (l.target === link.source))
  )) {
    graph.links.push(link);
  }
}

export default async function expandGraphToDepth(
  rootPostId: string,
  postsById: Record<string, GraphPost>,
  edges: GraphEdge[],
  depth: number,
  graph: Graph,
) {
  const visited = new Set<string>();
  const edgesByPostId = new Map<string, GraphEdge[]>();
  for (const edge of edges) {
    const sourceEdges = edgesByPostId.get(edge.source) ?? [];
    sourceEdges.push(edge);
    edgesByPostId.set(edge.source, sourceEdges);
    const targetEdges = edgesByPostId.get(edge.target) ?? [];
    targetEdges.push(edge);
    edgesByPostId.set(edge.target, targetEdges);
  }

  async function recurse(currentPostId: string, currentDepth: number) {
    const currentPost = postsById[currentPostId];
    if (!currentPost) return;

    // console.log('recurse', currentDepth, depth)
    if (currentDepth > depth) return;
    if (visited.has(currentPost.id)) return;
    visited.add(currentPost.id);

    const currentNode = { id: currentPost.id, title: currentPost.title, depth: currentDepth };
    addNodeIfNotExists(graph, currentNode);
    const connected = edgesByPostId.get(currentPost.id) ?? [];

    if (currentDepth < depth) {
      for (const edge of connected) {
        const adjacentId = edge.source === currentPost.id ? edge.target : edge.source;
        const adjacent = postsById[adjacentId];
        if (!adjacent) continue;
        addNodeIfNotExists(graph, { id: adjacent.id, title: adjacent.title, depth: currentDepth + 1 });
        addLinkIfNotExists(graph, { source: edge.source, target: edge.target, types: edge.types });
      }
    }

    for (const edge of connected) {
      const adjacentId = edge.source === currentPost.id ? edge.target : edge.source;
      if (visited.has(adjacentId)) continue;
      await recurse(adjacentId, currentDepth + 1);
    }
  }

  await recurse(rootPostId, 0);
  // console.log("Graph after recursion:", graph, depth);
}
