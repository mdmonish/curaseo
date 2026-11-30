import { json } from "@/lib/api";
import { destroySession } from "@/lib/auth/session";
import { isSameOrigin } from "@/lib/security/request";

export async function POST(req: Request) {
  if (!isSameOrigin(req)) return json({ error: "Request blocked." }, 403);
  await destroySession();
  return json({ ok: true });
}
