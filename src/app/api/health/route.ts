export const dynamic = "force-dynamic";

// BriefReady stores its workspace in the browser. A database is not needed
// for extraction or the reply loop, so readiness must not depend on one.
export async function GET() {
  return Response.json({ ok: true, storage: "browser-local" }, {
    headers: { "Cache-Control": "no-store" },
  });
}
