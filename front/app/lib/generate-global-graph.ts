import { Graph, GraphEdge, GraphPost } from "./type";

export function addLinkIfNotExists(graph: Graph, link: { source: string; target: string; types?: ('internalLink' | 'parentChildLink')[] }) {
  if (!graph.links.find((l) =>
    ((l.source === link.source) && (l.target === link.target))
    || ((l.source === link.target) && (l.target === link.source))
  )) {
    graph.links.push(link);
  }
}

export function processLinks(
  edge: GraphEdge,
  graph: Graph,
  validNodeIds: Set<string>,
) {
  if (!validNodeIds.has(edge.source) || !validNodeIds.has(edge.target)) return;
  const link = { source: edge.source, target: edge.target, types: edge.types };
  const node = graph.nodes.find((node) => node.id === edge.source);
  if (node?.val) node.val += 1;
  addLinkIfNotExists(graph, link);
}

export default async function generateGlobalGraph(
  posts: GraphPost[],
  edges: GraphEdge[],
  graph: Graph,
) {
  const validNodeIds = new Set(posts.map((post) => post.id));

  posts.map((post) => {

    // nodes
    const node = { id: post.id, title: post.title, val: 1};
    graph.nodes.push(node);

  });
  edges.forEach((edge) => {
    processLinks(edge, graph, validNodeIds);
  })
}
