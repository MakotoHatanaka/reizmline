// 保存用API（Netlify Functions + Netlify Blobs）
//   GET  /api/state        → { members, picks }
//   POST /api/picks        ← { updates: { <key>: { sel, inv } } } → { picks }
// すべてのリクエストに x-pass ヘッダー（合言葉）が必要。
// 合言葉は Netlify の環境変数 PASSCODE に設定する。
import { getStore } from "@netlify/blobs";
import members from "./members.mjs";

export const config = { path: "/api/*" };

const KEYS = new Set(members.map((m) => m.k));
const json = (body, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });

export default async (req) => {
  const pass = Netlify.env.get("PASSCODE");
  if (!pass) return json({ error: "no_passcode" }, 500);
  if (req.headers.get("x-pass") !== pass) return json({ error: "unauthorized" }, 401);

  const store = getStore({ name: "reizm", consistency: "strong" });
  const path = new URL(req.url).pathname;

  if (req.method === "GET" && path === "/api/state") {
    const picks = (await store.get("picks", { type: "json" })) || {};
    return json({ members, picks });
  }

  if (req.method === "POST" && path === "/api/picks") {
    let body;
    try { body = await req.json(); } catch { return json({ error: "bad_json" }, 400); }
    const updates = body && typeof body.updates === "object" ? body.updates : null;
    if (!updates) return json({ error: "bad_request" }, 400);
    const clean = {};
    for (const [k, v] of Object.entries(updates)) {
      if (!KEYS.has(k) || !v || typeof v !== "object") continue;
      clean[k] = { sel: !!v.sel, inv: !!v.inv };
    }
    // 同時に複数人が書き込んでも消えないよう、etag 付きで読み直して再試行する
    for (let i = 0; i < 8; i++) {
      const cur = await store.getWithMetadata("picks", { type: "json" });
      const picks = { ...(cur?.data || {}), ...clean };
      for (const k of Object.keys(picks)) if (!picks[k].sel && !picks[k].inv) delete picks[k];
      const res = await store.setJSON("picks", picks, cur ? { onlyIfMatch: cur.etag } : { onlyIfNew: true });
      if (res.modified) return json({ picks });
      await new Promise((r) => setTimeout(r, 50 + Math.random() * 150));
    }
    return json({ error: "busy" }, 503);
  }

  return json({ error: "not_found" }, 404);
};
