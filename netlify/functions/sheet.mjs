// Googleスプレッドシート（xlsx）を読み込んで、メンバー一覧に変換する
import { createHash } from "node:crypto";
import * as XLSX from "xlsx";

export const SHEET_ID = "1PL3Xx5USP3hyxsqh7HbeIILohEltvkk30vYshbR55Po";
export const SHEET_URL = `https://docs.google.com/spreadsheets/d/${SHEET_ID}/export?format=xlsx`;

const pad = (n) => String(n).padStart(2, "0");
const text = (v) => (v == null || v === "" ? "" : String(v).trim());

// Excelの日付シリアル値 → "2026/11/23 00:00:25"
function formatTs(v) {
  if (typeof v !== "number") return text(v);
  // マイクロ秒で丸めてから秒未満を切り捨て（フォームのタイムスタンプ表示と同じ）
  const sec = Math.floor(Math.round((v - 25569) * 86400 * 1e6) / 1e6);
  const d = new Date(sec * 1000);
  return `${d.getUTCFullYear()}/${pad(d.getUTCMonth() + 1)}/${pad(d.getUTCDate())} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())}`;
}

// 回答ごとのID：シート名＋タイムスタンプ＋名前から作るので、行が増減してもチェックがずれない
export const keyOf = (sheet, ts, name) => createHash("sha1").update(`${sheet}|${ts}|${name}`).digest("hex").slice(0, 12);

export function parseWorkbook(buf) {
  const wb = XLSX.read(buf, { type: "buffer" });
  const out = [];
  for (const sheet of wb.SheetNames) {
    const rows = XLSX.utils.sheet_to_json(wb.Sheets[sheet], { header: 1, raw: true, defval: null });
    for (const r of rows.slice(1)) {
      const name = text(r[1]);
      if (!name) continue;
      const ts = formatTs(r[0]);
      out.push({ k: keyOf(sheet, ts, name), n: sheet, ts, name, circle: text(r[2]), grade: text(r[3]), genre: text(r[4]), msg: text(r[5]) });
    }
  }
  return out;
}

export async function fetchSheet() {
  const res = await fetch(SHEET_URL, { redirect: "follow" });
  const type = res.headers.get("content-type") || "";
  if (!res.ok || type.includes("text/html")) throw new Error(`sheet fetch failed: ${res.status} ${type}`);
  const members = parseWorkbook(Buffer.from(await res.arrayBuffer()));
  if (!members.length) throw new Error("sheet is empty");
  return members;
}
