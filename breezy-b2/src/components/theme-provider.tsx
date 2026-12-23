"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  DEFAULT_DEPTH,
  DEFAULT_THEME,
  PALETTE_ITEMS,
  STORAGE_KEY,
  STORAGE_KEY_CUSTOM,
  STORAGE_KEY_DEPTH,
  getCustomPalette,
  getDepth,
  getTheme,
  hexToHslTriple,
  foregroundFor,
  normalizeHex,
  themes,
  type CustomPalette,
} from "@/lib/theme";

interface ThemeContextValue {
  theme: string;
  themes: typeof themes;
  setTheme: (value: string) => void;
  /** 全站颜色浓度 0-100（100=原色），存 localStorage 刷新保持 */
  depth: number;
  setDepth: (value: number) => void;
  /** 用户自定义调色盘：key → hex，内联覆盖 CSS 变量 */
  custom: CustomPalette;
  /** 设置某项自定义色（传 null 清除该项，回到主题默认） */
  setCustomColor: (key: string, hex: string | null) => void;
  /** 清除全部自定义色，回到当前主题默认 */
  clearCustom: () => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

/** 把主题 + 浓度应用到 <html>：浓度 100 为原色，不设滤镜避免无意义渲染 */
function applyToDocument(value: string, depth: number) {
  if (typeof document === "undefined") return;
  const opt = getTheme(value);
  const root = document.documentElement;
  root.setAttribute("data-theme", opt.value);
  root.style.colorScheme = opt.dark ? "dark" : "light";
  root.classList.toggle("dark", !!opt.dark);
  // 加在 <html> 上：fixed 元素仍相对视口定位（html 即视口框），不会错位
  root.style.filter = depth >= 100 ? "" : `saturate(${depth}%)`;
}

/**
 * 把自定义调色盘以 <html> 内联 style 写入对应 CSS 变量（优先级高于 [data-theme]）。
 * custom[key] 存在则覆盖，不存在则移除内联值，回退到主题默认。
 * 背景类颜色同步派生 -foreground（墨色/白色）保证可读。
 */
function applyCustom(custom: CustomPalette) {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  for (const item of PALETTE_ITEMS) {
    const hex = custom[item.key];
    const triple = hex ? hexToHslTriple(hex) : null;
    for (const v of item.vars) {
      if (triple) root.style.setProperty(v, triple);
      else root.style.removeProperty(v);
    }
    const fg = hex ? hexToHslTriple(foregroundFor(hex)) : null;
    for (const v of item.fgVars) {
      if (fg) root.style.setProperty(v, fg);
      else root.style.removeProperty(v);
    }
  }
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setThemeState] = useState<string>(DEFAULT_THEME);
  const [depth, setDepthState] = useState<number>(DEFAULT_DEPTH);
  const [custom, setCustomState] = useState<CustomPalette>({});
  // ref 保存最新值，供回调读取，避免闭包陈旧
  const themeRef = useRef(DEFAULT_THEME);
  const depthRef = useRef(DEFAULT_DEPTH);
  const customRef = useRef<CustomPalette>({});

  useEffect(() => {
    if (typeof window === "undefined") return;
    const savedTheme = window.localStorage.getItem(STORAGE_KEY);
    const savedDepth = window.localStorage.getItem(STORAGE_KEY_DEPTH);
    const savedCustom = window.localStorage.getItem(STORAGE_KEY_CUSTOM);
    const nextTheme = savedTheme ?? DEFAULT_THEME;
    const nextDepth = getDepth(savedDepth);
    const nextCustom = getCustomPalette(savedCustom);
    themeRef.current = nextTheme;
    depthRef.current = nextDepth;
    customRef.current = nextCustom;
    applyToDocument(nextTheme, nextDepth);
    applyCustom(nextCustom);
    setThemeState(nextTheme);
    setDepthState(nextDepth);
    setCustomState(nextCustom);
  }, []);

  const setTheme = useCallback((value: string) => {
    applyToDocument(value, depthRef.current);
    // 自定义色以内联 style 存在，切主题不清除，保持用户偏好；清除即回退主题默认
    themeRef.current = value;
    try {
      window.localStorage.setItem(STORAGE_KEY, value);
    } catch {
      /* 隐私模式忽略 */
    }
    setThemeState(value);
  }, []);

  const setDepth = useCallback((value: number) => {
    const v = Math.min(100, Math.max(0, Math.round(value)));
    applyToDocument(themeRef.current, v);
    depthRef.current = v;
    try {
      window.localStorage.setItem(STORAGE_KEY_DEPTH, String(v));
    } catch {
      /* 忽略 */
    }
    setDepthState(v);
  }, []);

  const persistCustom = useCallback((next: CustomPalette) => {
    customRef.current = next;
    applyCustom(next);
    try {
      window.localStorage.setItem(STORAGE_KEY_CUSTOM, JSON.stringify(next));
    } catch {
      /* 忽略 */
    }
    setCustomState(next);
  }, []);

  const setCustomColor = useCallback(
    (key: string, hex: string | null) => {
      const cur = customRef.current;
      let next: CustomPalette;
      if (hex === null) {
        next = { ...cur };
        delete next[key];
      } else {
        const h = normalizeHex(hex);
        if (!h) return; // 非法颜色忽略
        next = { ...cur, [key]: h };
      }
      persistCustom(next);
    },
    [persistCustom],
  );

  const clearCustom = useCallback(() => {
    persistCustom({});
  }, [persistCustom]);

  const value = useMemo(
    () => ({
      theme,
      themes,
      setTheme,
      depth,
      setDepth,
      custom,
      setCustomColor,
      clearCustom,
    }),
    [theme, depth, custom, setTheme, setDepth, setCustomColor, clearCustom],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
  const ctx = useContext(ThemeContext);
  if (!ctx) {
    throw new Error("useTheme 必须在 <ThemeProvider> 内使用");
  }
  return ctx;
}
