import type { NextRequest } from "next/server";
export function local(req: NextRequest) {
  const host = req.headers.get("host") ?? "";
  return (
    /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host) &&
    (!req.headers.get("origin") ||
      req.headers.get("origin") === "http://" + host) &&
    ["none", "same-origin", null].includes(req.headers.get("sec-fetch-site"))
  );
}
