// Best-effort per-process guard. For production with multiple serverless
// instances also configure a platform/WAF rate limit and provider spend cap.
const windowMs = 60_000;
const limit = 12;
const maxBuckets = 2_000;
const buckets = new Map<string, { count: number; expires: number }>();

export function guardRequest(request: Request): Response | null {
  if (Number(request.headers.get("content-length")) > 1_000_000) {
    return Response.json({ error: "Payload exceeds 1 MB." }, { status: 413 });
  }
  const now = Date.now();
  const key = request.headers.get("x-vercel-forwarded-for")?.split(",")[0]?.trim() ??
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
  for (const [id, bucket] of buckets) if (bucket.expires <= now) buckets.delete(id);
  if (!buckets.has(key) && buckets.size >= maxBuckets) return Response.json({ error: "Server busy; try again shortly." }, { status: 429 });
  const bucket = buckets.get(key) ?? { count: 0, expires: now + windowMs };
  if (bucket.count >= limit) return Response.json({ error: "Too many requests. Please retry in a minute." }, { status: 429, headers: { "Retry-After": String(Math.ceil((bucket.expires - now) / 1000)) } });
  bucket.count++;
  buckets.set(key, bucket);
  return null;
}
