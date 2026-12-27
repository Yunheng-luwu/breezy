/**
 * 松序主题中心 —— 单一数据源。
 * 全站颜色由 CSS 变量驱动（见 globals.css 的 [data-theme="..."] 块），
 * 切换主题 = 改 <html> 的 data-theme 属性，组件无需改动。
 * 选中后写入 localStorage，刷新保持。
 */

export interface ThemeOption {
  value: string;
  label: string;
  desc: string;
  /** 卡片上展示的三色预览（主色 / 辅助色 / 底色） */
  swatches: [string, string, string];
  /** 是否深色模式（影响 color-scheme 与滚动条等） */
  dark?: boolean;
}

/** 线上默认（保持不变）：中式墨韵 — 朱砂 + 宣纸 */
export const DEFAULT_THEME = "ink";

export const STORAGE_KEY = "breezy-theme";

/** 全站颜色浓度：100=原色，调低变淡（护眼），存 localStorage 刷新保持 */
export const STORAGE_KEY_DEPTH = "breezy-theme-depth";
export const DEFAULT_DEPTH = 100;

export function getDepth(value: string | null | undefined): number {
  // 注意 JS 坑：Number(null)===0、Number("")===0，会被误判为合法浓度 0，
  // 导致无 localStorage 记录的新访客被错误套上 saturate(0%) 变成黑白。
  // 显式排除 null / undefined / 空串，回退到默认浓度 100。
  if (value == null || value === "") return DEFAULT_DEPTH;
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 && n <= 100 ? Math.round(n) : DEFAULT_DEPTH;
}

export const themes: ThemeOption[] = [
  {
    value: "ink",
    label: "墨韵",
    desc: "中式朱砂 · 宣纸（默认）",
    swatches: ["#B8312F", "#2A201C", "#F1E9DA"],
  },
  {
    value: "mint",
    label: "薄荷绿",
    desc: "清爽护眼",
    swatches: ["#2EAD57", "#A7E8B8", "#ECF9F0"],
  },
  {
    value: "sun",
    label: "暖阳橙",
    desc: "温暖明亮",
    swatches: ["#FF9500", "#FFD9A6", "#FFF4E2"],
  },
  {
    value: "sakura",
    label: "樱花粉",
    desc: "柔和甜美",
    swatches: ["#FF6B9D", "#FFC2D6", "#FFF0F5"],
  },
  {
    value: "sky",
    label: "晴空蓝",
    desc: "清透安静",
    swatches: ["#3B9BFF", "#B8DBFF", "#EDF6FF"],
  },
  {
    value: "mocha",
    label: "奶咖棕",
    desc: "低饱和大地色",
    swatches: ["#A9825C", "#D9C4A6", "#F5EFE5"],
  },
  {
    value: "night",
    label: "极夜黑",
    desc: "深色模式",
    swatches: ["#5AC8FA", "#3A3A3C", "#0B0B0D"],
    dark: true,
  },
];

export function getTheme(value: string | null | undefined): ThemeOption {
  return themes.find((t) => t.value === value) ?? themes[0];
}

/* ========================================================================
 * 自定义调色盘：用户可用取色器覆盖部分语义色。
 * 实现方式：把 hex 转成 HSL 三元组，以 <html> 内联 style 写入对应 CSS 变量，
 * 优先级高于 [data-theme] 声明；存 localStorage 刷新保持；清除即回到主题默认。
 * 改背景类颜色时，对应的 -foreground 按亮度自动派生为墨色/白色，保证可读。
 * ====================================================================== */

/** key（调色盘项 id）→ 用户选的 hex（#rrggbb） */
export type CustomPalette = Record<string, string>;

export const STORAGE_KEY_CUSTOM = "breezy-theme-custom";

export interface PaletteItem {
  /** 调色盘项 id，也是 CustomPalette 的键 */
  key: string;
  /** 中文标签 */
  label: string;
  /** 选中的 hex 会同时写入这些 CSS 变量（值为 HSL 三元组，不含 hsl()） */
  vars: string[];
  /** 背景类颜色对应的前景变量，改色时自动派生墨色/白色；非背景项为空 */
  fgVars: string[];
  /** 展示在标签旁的简短说明 */
  hint?: string;
}

/** 暴露给用户自定义的语义色（顺序即 UI 展示顺序） */
export const PALETTE_ITEMS: PaletteItem[] = [
  { key: "primary", label: "主色", vars: ["--primary"], fgVars: ["--primary-foreground"], hint: "按钮 / 标签 / 强调" },
  { key: "secondary", label: "次要色", vars: ["--secondary"], fgVars: ["--secondary-foreground"], hint: "次要按钮" },
  { key: "accent", label: "标记色", vars: ["--accent"], fgVars: ["--accent-foreground"], hint: "标记 / 高亮" },
  { key: "background", label: "页面背景", vars: ["--background"], fgVars: ["--foreground"] },
  { key: "card", label: "卡片背景", vars: ["--card"], fgVars: ["--card-foreground"] },
  { key: "border", label: "描边 / 输入框", vars: ["--border", "--input"], fgVars: [] },
  { key: "ring", label: "焦点环", vars: ["--ring"], fgVars: [] },
];

/** 派生前景色：亮底用墨色，暗底用白色 */
export const FG_DARK = "#2A201C"; // 墨
export const FG_LIGHT = "#FFFFFF"; // 白

const HEX_RE = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i;

export function normalizeHex(input: string): string | null {
  const m = HEX_RE.exec((input || "").trim());
  if (!m) return null;
  let h = m[1];
  if (h.length === 3) h = h.split("").map((c) => c + c).join("");
  return "#" + h.toLowerCase();
}

export function hexToHsl(hex: string): { h: number; s: number; l: number } | null {
  const h = normalizeHex(hex);
  if (!h) return null;
  const r = parseInt(h.slice(1, 3), 16) / 255;
  const g = parseInt(h.slice(3, 5), 16) / 255;
  const b = parseInt(h.slice(5, 7), 16) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  const d = max - min;
  const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
  let hue = 0;
  if (d !== 0) {
    switch (max) {
      case r:
        hue = ((g - b) / d) % 6;
        break;
      case g:
        hue = (b - r) / d + 2;
        break;
      default:
        hue = (r - g) / d + 4;
    }
    hue *= 60;
    if (hue < 0) hue += 360;
  }
  return { h: Math.round(hue), s: Math.round(s * 100), l: Math.round(l * 100) };
}

/** hex → "H S% L%"（写 CSS 变量用） */
export function hexToHslTriple(hex: string): string | null {
  const c = hexToHsl(hex);
  return c ? `${c.h} ${c.s}% ${c.l}%` : null;
}

/** "H S% L%" → #rrggbb（从 computed style 回显取色器用） */
export function hslTripleToHex(triple: string): string | null {
  const m = /^\s*([\d.]+)\s+([\d.]+)%\s+([\d.]+)%\s*$/.exec(triple || "");
  if (!m) return null;
  const h = Number(m[1]) / 360;
  const s = Number(m[2]) / 100;
  const l = Number(m[3]) / 100;
  const hue2rgb = (p: number, q: number, t: number) => {
    if (t < 0) t += 1;
    if (t > 1) t -= 1;
    if (t < 1 / 6) return p + (q - p) * 6 * t;
    if (t < 1 / 2) return q;
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
    return p;
  };
  let r: number, g: number, b: number;
  if (s === 0) {
    r = g = b = l;
  } else {
    const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
    const p = 2 * l - q;
    r = hue2rgb(p, q, h + 1 / 3);
    g = hue2rgb(p, q, h);
    b = hue2rgb(p, q, h - 1 / 3);
  }
  const to2 = (v: number) =>
    Math.round(Math.min(1, Math.max(0, v)) * 255)
      .toString(16)
      .padStart(2, "0");
  return `#${to2(r)}${to2(g)}${to2(b)}`;
}

/** 相对亮度 > 0.179 视为浅色（应配深色字） */
export function isLightHex(hex: string): boolean {
  const c = normalizeHex(hex);
  if (!c) return true;
  const lin = (v: number) =>
    v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  const r = parseInt(c.slice(1, 3), 16) / 255;
  const g = parseInt(c.slice(3, 5), 16) / 255;
  const b = parseInt(c.slice(5, 7), 16) / 255;
  const L = 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
  return L > 0.179;
}

/** 根据背景亮度返回前景 hex（墨色 / 白色） */
export function foregroundFor(hex: string): string {
  return isLightHex(hex) ? FG_DARK : FG_LIGHT;
}

export function getCustomPalette(value: string | null | undefined): CustomPalette {
  if (!value) return {};
  try {
    const obj = JSON.parse(value);
    if (!obj || typeof obj !== "object") return {};
    const out: CustomPalette = {};
    for (const k of Object.keys(obj)) {
      const h = normalizeHex(obj[k]);
      if (h) out[k] = h;
    }
    return out;
  } catch {
    return {};
  }
}
