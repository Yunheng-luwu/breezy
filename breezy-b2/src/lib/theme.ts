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
    value: "twilight",
    label: "暮光紫",
    desc: "沉稳专注",
    swatches: ["#7C5CFF", "#D1C7F7", "#F3F1FF"],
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
