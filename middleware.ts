// 巽風易學決策系統：整站登入（帳密同巽風奇門，只存 SHA-256 雜湊）＋登入防猜。
// Next.js middleware（Edge）。登入成功後記住一年（HttpOnly cookie）。
import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

// 只鎖「頁面」；/api/* 不經登入（GitHub Pages 介面需跨網域呼叫 /api/council，其 CORS 已限 github.io，personas/金鑰已在伺服器端）。
export const config = { matcher: ["/((?!_next/static|_next/image|favicon.ico|api/).*)"] };

const HASH = "0e42992f35380998474b08c1df039d7cbab20c5e438b4ca4303df3ed7ae87176";
const TOKEN = "4234fd9a59bcb5a4e896e469c3e2edd74f80c8f273eab745be2c5b81921ef243";

const FORM = (err: string) =>
  '<!doctype html><html lang="zh-Hant-TW"><head><meta charset="utf-8">' +
  '<meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex, nofollow">' +
  '<meta name="theme-color" content="#17120e"><title>巽風易學決策系統｜登入</title><style>' +
  "*{box-sizing:border-box}body{margin:0;min-height:100vh;display:grid;place-items:center;background:#17120e;color:#efe6d2;font:16px/1.6 'Noto Sans TC','Microsoft JhengHei',sans-serif;padding:16px}" +
  "form{width:100%;max-width:340px;background:#221b15;border:1px solid #8c7442;border-radius:10px;padding:28px 22px}" +
  ".seal{width:56px;height:56px;margin:0 auto 10px;display:grid;place-items:center;background:#b8322a;border-radius:6px;font:900 34px/1 serif;color:#efe6d2}" +
  "h1{margin:0 0 18px;text-align:center;font:600 20px serif;color:#c9a45c;letter-spacing:.1em}" +
  "label{display:block;margin:12px 0 4px;color:#b5a98f;font-size:14px}" +
  "input{width:100%;padding:12px;font-size:17px;background:#17120e;border:1px solid #2f261e;border-radius:6px;color:#efe6d2}" +
  "input:focus{outline:none;border-color:#c9a45c}" +
  "button{width:100%;margin-top:20px;padding:13px;font-size:17px;font-weight:700;background:#c9a45c;color:#17120e;border:0;border-radius:6px}" +
  ".err{margin:14px 0 0;color:#e36d63;text-align:center}" +
  '</style></head><body><form method="post" action="/__login">' +
  '<div class="seal">巽</div><h1>巽風易學決策系統</h1>' +
  '<label for="u">帳號</label><input id="u" name="u" autocomplete="username" autocapitalize="off" required>' +
  '<label for="p">密碼</label><input id="p" name="p" type="password" autocomplete="current-password" required>' +
  '<button type="submit">登入</button>' +
  (err ? '<p class="err">' + err + "</p>" : "") +
  "</form></body></html>";
const PAGE_OK = FORM("");
const PAGE_ERR = (msg = "帳號或密碼不對，請再試一次") => FORM(msg);

async function sha256(text: string) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, "0")).join("");
}
const htmlRes = (body: string, status = 200) =>
  new NextResponse(body, { status, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "x-robots-tag": "noindex, nofollow" } });

// 登入防猜：同一 IP 15 分鐘內打錯 8 次 → 暫停 15 分鐘；每次打錯多等 1 秒。Upstash 優先，否則單機記憶體。
const LOCK_KEY = "yx:lf:";
const LOCK_MAX = 8, LOCK_SEC = 900;
const memFails = new Map<string, { n: number; until: number }>();
function lockStore() {
  const env = (typeof process !== "undefined" && process.env) || ({} as Record<string, string>);
  const pick = (re: RegExp) => { const k = Object.keys(env).find((x) => re.test(x) && !/READ_ONLY/.test(x) && env[x]); return k ? (env[k] as string) : ""; };
  const url = pick(/(REST_API_URL|REDIS_REST_URL)$/), token = pick(/(REST_API_TOKEN|REDIS_REST_TOKEN)$/);
  return url && token ? { url: url.replace(/[/]$/, ""), token } : null;
}
async function lockCmd(cmd: (string | number)[]) {
  const c = lockStore();
  if (!c) return undefined;
  try {
    const r = await fetch(c.url, { method: "POST", headers: { authorization: "Bearer " + c.token, "content-type": "application/json" }, body: JSON.stringify(cmd) });
    return (await r.json()).result;
  } catch { return undefined; }
}
const clientIp = (req: NextRequest) => (req.headers.get("x-real-ip") || req.headers.get("x-forwarded-for") || "unknown").split(",")[0].trim();
async function failCount(ip: string) {
  const v = await lockCmd(["GET", LOCK_KEY + ip]);
  if (v !== undefined) return Number(v) || 0;
  const m = memFails.get(ip);
  return m && m.until > Date.now() ? m.n : 0;
}
async function addFail(ip: string) {
  const n = await lockCmd(["INCR", LOCK_KEY + ip]);
  if (n !== undefined) { if (Number(n) === 1) await lockCmd(["EXPIRE", LOCK_KEY + ip, LOCK_SEC]); return; }
  const m = memFails.get(ip);
  memFails.set(ip, m && m.until > Date.now() ? { n: m.n + 1, until: m.until } : { n: 1, until: Date.now() + LOCK_SEC * 1000 });
}
async function clearFail(ip: string) { memFails.delete(ip); await lockCmd(["DEL", LOCK_KEY + ip]); }
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function middleware(request: NextRequest) {
  const url = new URL(request.url);
  if (url.pathname === "/__login") {
    if (request.method !== "POST") return NextResponse.redirect(new URL("/", url), 303);
    const ip = clientIp(request);
    if ((await failCount(ip)) >= LOCK_MAX) return htmlRes(PAGE_ERR("嘗試次數太多，請 15 分鐘後再試"), 429);
    let u = "", p = "";
    try { const f = await request.formData(); u = String(f.get("u") || "").trim().toLowerCase(); p = String(f.get("p") || "").trim(); } catch { /* 空表單 */ }
    if ((await sha256(u + ":" + p)) !== HASH) { await addFail(ip); await sleep(1000); return htmlRes(PAGE_ERR()); }
    await clearFail(ip);
    const res = new NextResponse(null, { status: 303, headers: { location: "/", "cache-control": "no-store" } });
    res.cookies.set("yx", TOKEN, { path: "/", maxAge: 31536000, secure: true, httpOnly: true, sameSite: "lax" });
    return res;
  }
  const cookie = request.headers.get("cookie") || "";
  if (cookie.split(/;\s*/).includes("yx=" + TOKEN)) return NextResponse.next(); // 已登入
  return htmlRes(PAGE_OK);
}
