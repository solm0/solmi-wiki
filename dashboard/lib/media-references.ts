export type MediaReference = {
  key: string;
  kind: "image" | "video" | "audio";
  alt: string;
  thumbnail?: boolean;
};

export function mediaReferences(content: unknown, thumbnail?: string | null) {
  const refs: MediaReference[] = [];
  function visit(value: unknown) {
    if (!value || typeof value !== "object") return;
    const node = value as Record<string, unknown>;
    const key = node.mediaId || node.imageSrc;
    if (typeof key === "string" && key.trim()) {
      refs.push({
        key: key.trim(),
        kind:
          node.type === "video" || node.type === "audio" ? node.type : "image",
        alt: typeof node.alt === "string" ? node.alt : "",
      });
    }
    Object.values(value).forEach(visit);
  }
  visit(content);
  if (thumbnail?.trim())
    refs.push({
      key: thumbnail.trim(),
      kind: "image",
      alt: "",
      thumbnail: true,
    });
  return refs;
}

// Receives published rows in publication order. Keep the first occurrence in each post.
export function photobookEntries(
  posts: {
    id: string;
    title: string;
    tagName: string | null;
    content: unknown;
    thumbnail: string | null;
  }[],
  excluded: ReadonlySet<string> = new Set(),
) {
  return posts
    .filter((post) => post.tagName === "방랑")
    .map((post) => {
      const seen = new Set<string>();
      const images = mediaReferences(post.content, post.thumbnail)
        .filter(
          (ref) =>
            ref.kind === "image" &&
            !excluded.has(ref.key) &&
            !seen.has(ref.key) &&
            seen.add(ref.key),
        )
        .map(({ key, alt }) => ({ imageSrc: key, alt }));
      return { postId: post.id, title: post.title, images };
    })
    .filter((entry) => entry.images.length);
}

// Older editor tabs may still submit cached type and GIF flags.
export function stripMediaFields(value: unknown): void {
  if (!value || typeof value !== "object") return;
  const node = value as Record<string, unknown>;
  if (typeof node.mediaId === "string") {
    delete node.type;
    delete node.isGif;
  }
  Object.values(value).forEach(stripMediaFields);
}
