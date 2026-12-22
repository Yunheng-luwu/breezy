import type { Metadata } from "next";
import "./globals.css";
import { ThemeProvider } from "@/components/theme-provider";

export const metadata: Metadata = {
  title: "松序 Breezy · 轻养生 AI 助手",
  description:
    "松序 Breezy — 中式中医轻养生 Web 应用。八段锦 AI 跟练、AI 健康对话、食疗调理、穴位推荐，让养生融入日常。",
};

// 防闪烁：在 React 水合前，先把已保存的主题写入 <html>，
// 保证首帧 CSS 变量就是用户上次选择的主题。
const noFlashScript = `(function(){try{var t=localStorage.getItem('breezy-theme')||'ink';var dp=parseInt(localStorage.getItem('breezy-theme-depth'),10);if(!(dp>=0&&dp<=100))dp=100;var d={night:1};var r=document.documentElement;r.setAttribute('data-theme',t);r.style.colorScheme=d[t]?'dark':'light';r.classList.toggle('dark',!!d[t]);if(dp!==100)r.style.filter='saturate('+dp+'%)';}catch(e){}})();`;

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="zh-CN" suppressHydrationWarning>
      <body className="paper-texture">
        <script dangerouslySetInnerHTML={{ __html: noFlashScript }} />
        <ThemeProvider>{children}</ThemeProvider>
      </body>
    </html>
  );
}
