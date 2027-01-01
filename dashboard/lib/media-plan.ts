type Post = {
  id: string;
  title: string;
  work: boolean;
  tagName: string | null;
};
type Reference = { key: string; postId: string; source: string };
type Match = { key: string; paths: string[] };

export function mediaPlan(
  posts: Post[],
  references: Reference[],
  matches: Match[],
) {
  const byId = new Map(posts.map((post) => [post.id, post]));
  const files = new Map(matches.map((m) => [m.key, m.paths]));
  const claimed = new Set<string>();
  const positions = new Map<string, number>();
  const plan = [];
  // Body order defines initial numbering. A shared file keeps one home.
  for (const ref of [
    ...references.filter((r) => r.source !== "thumbnail"),
    ...references.filter((r) => r.source === "thumbnail"),
  ]) {
    if (ref.source === "historical" || claimed.has(ref.key)) continue;
    const post = byId.get(ref.postId);
    const paths = files.get(ref.key);
    if (!post || paths?.length !== 1) continue;
    claimed.add(ref.key);
    const file = paths[0];
    const category =
      file
        .split("/")
        .slice(0, -1)
        .find((p) => ["travel", "work", "code"].includes(p)) ??
      (post.tagName === "방랑" ? "travel" : post.work ? "work" : "");
    const title = Array.from(
      post.title
        .normalize()
        .replace(/[/:\\\x00-\x1f]/g, "-")
        .trim(),
    )
      .slice(0, 50)
      .join("");
    const folder = post.id + "_" + title;
    const position = (positions.get(folder) ?? 0) + 1;
    positions.set(folder, position);
    const extension = file
      .split("/")
      .pop()
      ?.match(/\.[a-z0-9]+$/i)?.[0];
    if (!extension) continue;
    const relativePath = [
      category,
      folder,
      String(position).padStart(3, "0") + extension.toLowerCase(),
    ]
      .filter(Boolean)
      .join("/");
    plan.push({ key: ref.key, file, relativePath });
  }
  return plan;
}
