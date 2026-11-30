// 保存用API（Netlify Functions + Netlify Blobs）
//   GET  /api/state        → { members, picks, source, fetchedAt }
//   POST /api/picks        ← { updates: { <key>: { sel, inv } } } → { picks }
// メンバー一覧は Googleスプレッドシートから直接読み込む（30秒キャッシュ）。
// 読めなかったときは、最後に読めた一覧 → 同梱の members.mjs の順に使う。
// Netlify の環境変数 PASSCODE を設定した場合のみ、x-pass ヘッダー（合言葉）が必要になる。
import { getStore } from "@netlify/blobs";
import bundled from "./members.mjs";
import { fetchSheet } from "./sheet.mjs";

export const config = { path: "/api/*" };

const CACHE_MS = 30_000;
let cache = null; // { members, source, fetchedAt, at }

const json = (body, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });

async function getMembers(store) {
  if (cache && Date.now() - cache.at < CACHE_MS) return cache;
  try {
    const members = await fetchSheet();
    const fetchedAt = new Date().toISOString();
    const prev = await store.get("members", { type: "json" });
    if (!prev || JSON.stringify(prev.members) !== JSON.stringify(members)) {
      await store.setJSON("members", { members, fetchedAt });
    }
    cache = { members, source: "sheet", fetchedAt, at: Date.now() };
  } catch (e) {
    console.error(e);
    const saved = await store.get("members", { type: "json" });
    cache = saved
      ? { members: saved.members, source: "saved", fetchedAt: saved.fetchedAt, at: Date.now() - CACHE_MS / 2 }
      : { members: bundled, source: "bundled", fetchedAt: null, at: Date.now() - CACHE_MS / 2 };
  }
  return cache;
}

export default async (req) => {
  const pass = Netlify.env.get("PASSCODE");
  if (pass && req.headers.get("x-pass") !== pass) return json({ error: "unauthorized" }, 401);

  const store = getStore({ name: "reizm", consistency: "strong" });
  const path = new URL(req.url).pathname;

  if (req.method === "GET" && path === "/api/state") {
    const [m, picks] = await Promise.all([getMembers(store), store.get("picks", { type: "json" })]);
    return json({ members: m.members, picks: picks || {}, source: m.source, fetchedAt: m.fetchedAt });
  }

  if (req.method === "POST" && path === "/api/picks") {
    let body;
    try { body = await req.json(); } catch { return json({ error: "bad_json" }, 400); }
    const updates = body && typeof body.updates === "object" ? body.updates : null;
    if (!updates) return json({ error: "bad_request" }, 400);
    const keys = new Set((await getMembers(store)).members.map((m) => m.k));
    const clean = {};
    for (const [k, v] of Object.entries(updates)) {
      if (!keys.has(k) || !v || typeof v !== "object") continue;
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
