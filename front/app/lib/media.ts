export function bypassOptimization(source: string) {
  return source.endsWith(".gif");
}

// Public image names include a content hash after the persistent media ID.
export function photoAnchor(source: string) {
  const id = /^\/media\/images\/([\da-f-]{36})\./i.exec(source)?.[1];
  return id ? "photo-" + id : undefined;
}
