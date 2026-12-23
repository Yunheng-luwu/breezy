import type { Metadata } from "next";
import "./globals.css";
import { ThemeProvider } from "@/components/theme-provider";

export const metadata: Metadata = {
  title: "松序 Breezy · 轻养生 AI 助手",
  description:
    "松序 Breezy — 中式中医轻养生 Web 应用。八段锦 AI 跟练、AI 健康对话、食疗调理、穴位推荐，让养生融入日常。",
};

// 防闪烁：在 React 水合前，先把已保存的主题 / 浓度 / 自定义调色盘写入 <html>，
// 保证首帧 CSS 变量就是用户上次的选择，避免刷新闪一帧默认色。
const noFlashScript = `(function(){try{var t=localStorage.getItem('breezy-theme')||'ink';var dp=parseInt(localStorage.getItem('breezy-theme-depth'),10);if(!(dp>=0&&dp<=100))dp=100;var d={night:1};var r=document.documentElement;r.setAttribute('data-theme',t);r.style.colorScheme=d[t]?'dark':'light';r.classList.toggle('dark',!!d[t]);if(dp!==100)r.style.filter='saturate('+dp+'%)';var c=JSON.parse(localStorage.getItem('breezy-theme-custom')||'{}');function nx(h){h=(h||'').trim().replace(/^#/,'');if(h.length===3)h=h.split('').map(function(x){return x+x}).join('');if(!/^[0-9a-fA-F]{6}$/.test(h))return null;return h;}function h2h(h){h=nx(h);if(!h)return null;var rr=parseInt(h.slice(0,2),16)/255,gg=parseInt(h.slice(2,4),16)/255,bb=parseInt(h.slice(4,6),16)/255;var mx=Math.max(rr,gg,bb),mn=Math.min(rr,gg,bb),l=(mx+mn)/2,d=mx-mn,s=d===0?0:d/(1-Math.abs(2*l-1)),H=0;if(d!==0){switch(mx){case rr:H=((gg-bb)/d)%6;break;case gg:H=(bb-rr)/d+2;break;default:H=(rr-gg)/d+4;}H*=60;if(H<0)H+=360;}return Math.round(H)+' '+Math.round(s*100)+'% '+Math.round(l*100)+'%';}function fg(h){var cc=nx(h);if(!cc)return null;var lin=function(v){return v<=0.03928?v/12.92:Math.pow((v+0.055)/1.055,2.4);};var L=0.2126*lin(parseInt(cc.slice(0,2),16)/255)+0.7152*lin(parseInt(cc.slice(2,4),16)/255)+0.0722*lin(parseInt(cc.slice(4,6),16)/255);return h2h(L>0.179?'#2A201C':'#FFFFFF');}var map=[['primary',['--primary'],['--primary-foreground']],['secondary',['--secondary'],['--secondary-foreground']],['accent',['--accent'],['--accent-foreground']],['background',['--background'],['--foreground']],['card',['--card'],['--card-foreground']],['border',['--border','--input'],[]],['ring',['--ring'],[]]];for(var i=0;i<map.length;i++){var key=map[i][0],vars=map[i][1],fgv=map[i][2],hex=c[key];if(!hex)continue;var tri=h2h(hex);if(!tri)continue;for(var j=0;j<vars.length;j++)r.style.setProperty(vars[j],tri);var f=fg(hex);for(var k=0;k<fgv.length;k++)r.style.setProperty(fgv[k],f);}}catch(e){}})();`;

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
