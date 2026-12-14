import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "巽風 AI 會議室",
  description: "ChatGPT 風羿分身、Gemini 風羿分身、DeepSeek 攻防，最後由 ChatGPT 統整。",
  robots: "noindex, nofollow",
  other: { copyright: "© 巽風堪輿研究中心（風羿老師）版權所有。本程式、personas 指令、解讀規則與資料均受著作權保護；未經書面授權，禁止複製、改作、反組譯、散布、用於訓練或蒸餾任何模型。" },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="zh-Hant">
      <body>{children}</body>
    </html>
  );
}
