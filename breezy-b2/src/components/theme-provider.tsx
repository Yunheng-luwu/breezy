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
  STORAGE_KEY,
  STORAGE_KEY_DEPTH,
  getDepth,
  getTheme,
  themes,
} from "@/lib/theme";

interface ThemeContextValue {
  theme: string;
  themes: typeof themes;
  setTheme: (value: string) => void;
  /** 全站颜色浓度 0-100（100=原色），存 localStorage 刷新保持 */
  depth: number;
  setDepth: (value: number) => void;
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

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setThemeState] = useState<string>(DEFAULT_THEME);
  const [depth, setDepthState] = useState<number>(DEFAULT_DEPTH);
  // ref 保存最新值，供 setTheme/setDepth 回调读取，避免闭包陈旧
  const themeRef = useRef(DEFAULT_THEME);
  const depthRef = useRef(DEFAULT_DEPTH);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const savedTheme = window.localStorage.getItem(STORAGE_KEY);
    const savedDepth = window.localStorage.getItem(STORAGE_KEY_DEPTH);
    const nextTheme = savedTheme ?? DEFAULT_THEME;
    const nextDepth = getDepth(savedDepth);
    themeRef.current = nextTheme;
    depthRef.current = nextDepth;
    applyToDocument(nextTheme, nextDepth);
    setThemeState(nextTheme);
    setDepthState(nextDepth);
  }, []);

  const setTheme = useCallback((value: string) => {
    applyToDocument(value, depthRef.current);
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

  const value = useMemo(
    () => ({ theme, themes, setTheme, depth, setDepth }),
    [theme, depth, setTheme, setDepth],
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
