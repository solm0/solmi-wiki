import { Graph, GraphPost, PostLinkSummary } from "./type";

export function addNodeIfNotExists(graph: Graph, node: { id: string; title: string; depth: number; }) {
  if (!graph.nodes.find((n) => n.id === node.id)) {
    graph.nodes.push(node);
  }
}

export function addLinkIfNotExists(graph: Graph, link: { source: string; target: string }) {
  if (!graph.links.find((l) =>
    ((l.source === link.source) && (l.target === link.target))
    || ((l.source === link.target) && (l.target === link.source))
  )) {
    graph.links.push(link);
  }
}

function addOutgoingLinks(
  post: GraphPost,
  graph: Graph,
  depth: number,
) {
  post.internalLinks?.forEach(l => {
    if (!l.id || !l.title) return;
    const node = { id: l.id, title: l.title, depth: depth + 1 };
    addNodeIfNotExists(graph, node);
    addLinkIfNotExists(graph, { source: post.id, target: l.id });
  });
}

function addIncomingLinks(
  post: GraphPost,
  incoming: PostLinkSummary[],
  graph: Graph,
  depth: number,
) {
  incoming.forEach((source) => {
    if (!source.id || !source.title) return;
    addNodeIfNotExists(graph, { id: source.id, title: source.title, depth: depth + 1 });
    addLinkIfNotExists(graph, { source: source.id, target: post.id });
  });
}

export default async function expandGraphToDepth(
  rootPostId: string,
  postsById: Record<string, GraphPost>,
  depth: number,
  graph: Graph,
) {
  const visited = new Set<string>();
  const incomingByTarget = new Map<string, PostLinkSummary[]>();
  for (const source of Object.values(postsById)) {
    for (const target of source.internalLinks ?? []) {
      if (!target.id || !target.title) continue;
      const incoming = incomingByTarget.get(target.id) ?? [];
      incoming.push({ id: source.id, title: source.title });
      incomingByTarget.set(target.id, incoming);
    }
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
    const incoming = incomingByTarget.get(currentPost.id) ?? [];

    if (currentDepth < depth) {
      addOutgoingLinks(currentPost, graph, currentDepth);
      addIncomingLinks(currentPost, incoming, graph, currentDepth);
    }

    const nextPosts: PostLinkSummary[] = [
      ...(currentPost.internalLinks || []),
      ...incoming,
    ];
    // console.log('nextPosts', nextPosts)
    
    for (const childPost of nextPosts) {
      if (!childPost || visited.has(childPost.id)) continue;
      await recurse(childPost.id, currentDepth + 1);
    }
  }

  await recurse(rootPostId, 0);
  // console.log("Graph after recursion:", graph, depth);
}
