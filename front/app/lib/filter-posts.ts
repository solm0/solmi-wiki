import { GraphPost, Post } from "./type";

type RecursiveTextNode = {
  text?: string;
  children?: RecursiveTextNode[];
  content?: RecursiveTextNode[];
};

function recurse(node: RecursiveTextNode): string {
  if (typeof node?.text === 'string') return node.text;
  if (Array.isArray(node?.children) || Array.isArray(node?.content)) {
    return (node.children ?? node.content ?? []).map(recurse).join(' ');
  }
  return '';
}

function extractTextFromRichText(document: RecursiveTextNode[] | RecursiveTextNode | undefined): string {
  if (!document) return '';
  return Array.isArray(document) ? document.map(recurse).join(' ') : recurse(document);
}

type FilterablePost = Post | GraphPost;

export default function filterPosts<T extends FilterablePost>({
  posts,
  tag = null,
  search = null,
  keywords = null,
}: {
  posts: T[],
  tag?: string | null,
  search?: string | null,
  keywords?: string[] | null,
}): T[] {
  let filtered = posts;

  // tag
  if (tag) {
    filtered = filtered.filter(post => {
      const tags = Array.isArray(post.tags) ? post.tags : post.tags ? [post.tags] : [];
      return tags.some((postTag) => postTag.name === tag);
    });
  }

  // search
  if (search) {
    const searchablePosts = filtered.map(post => ({
      ...post,
      title: post.title,
      text: extractTextFromRichText('content' in post ? post.content?.document : undefined),
    }));
  
    filtered = searchablePosts.filter(post => {
      const lowerSearch = search.toLowerCase();
      return post.title.toLowerCase().includes(lowerSearch) ||
        post.text.toLowerCase().includes(lowerSearch);
    })
  }

  // keyword
  if (keywords && keywords.length > 0) {
    filtered = filtered.filter(post => {
      const postKeywords = post.keywords ? post.keywords?.map(pk => pk.name) : [];
      return keywords.every(kw => postKeywords.includes(kw));
    });
  }

  return filtered;

}
