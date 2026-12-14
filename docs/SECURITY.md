# 巽風易學決策系統（xunfeng-yixue-system）防護說明

自己用的 Next.js 決策系統（AI 軍團）。防護原則：整站登入＋防猜。

## 1. AI 金鑰與指令（原已在伺服器端）
- OPENAI/GEMINI/DEEPSEEK 金鑰只在 Vercel 環境變數，經 `app/api/council/route.ts` 伺服器端呼叫，不下放客戶端。
- personas 指令（`lib/personas.ts`）在伺服器端。

## 2. 整站登入（本次新增）
- `middleware.ts`（Next.js Edge）：整站需登入，帳密同巽風奇門（只存 SHA-256 雜湊），登入後記住一年（HttpOnly cookie `yx`）。
- **只鎖頁面**：`/api/*`（含 `/api/council`）不經登入，讓現有 GitHub Pages 介面可繼續跨網域呼叫。
- `/api/council` 的 CORS 已限 `kingking12180823-ui.github.io`；personas 指令與金鑰已在伺服器端，開放 API 不外洩專有內容。

## 3. 登入防猜（本次新增）
- 同一 IP 15 分鐘內打錯 8 次 → 暫停 15 分鐘；每次打錯多等 1 秒。
- 無 Upstash 時用單機記憶體計數（Edge 實例重用期間有效）；要更穩固可連 Upstash。

## 4. 著作權
- layout metadata 加 noindex 與版權聲明。
