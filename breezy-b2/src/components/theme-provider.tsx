"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { DEFAULT_THEME, STORAGE_KEY, getTheme, themes } from "@/lib/theme";

interface ThemeContextValue {
  theme: string;
  themes: typeof themes;
  setTheme: (value: string) => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

/** 把主题应用到 <html>：data-theme + color-scheme + dark 类 */
function applyToDocument(value: string) {
  if (typeof document === "undefined") return;
  const opt = getTheme(value);
  const root = document.documentElement;
  root.setAttribute("data-theme", opt.value);
  root.style.colorScheme = opt.dark ? "dark" : "light";
  // 兼容 tailwind darkMode:"class"（当前无 dark: 工具类，保留以便将来扩展）
  root.classList.toggle("dark", !!opt.dark);
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  // 首帧用默认值；真实主题由根 layout 的内联脚本先写入 DOM（防闪烁），
  // 这里在挂载后同步 state，保证 UI 选中态正确。
  const [theme, setThemeState] = useState<string>(DEFAULT_THEME);

  useEffect(() => {
    const saved =
      typeof window !== "undefined" ? window.localStorage.getItem(STORAGE_KEY) : null;
    const next = saved ?? DEFAULT_THEME;
    applyToDocument(next);
    setThemeState(next);
  }, []);

  const setTheme = useCallback((value: string) => {
    applyToDocument(value);
    try {
      window.localStorage.setItem(STORAGE_KEY, value);
    } catch {
      /* 隐私模式忽略 */
    }
    setThemeState(value);
  }, []);

  const value = useMemo(
    () => ({ theme, themes, setTheme }),
    [theme, setTheme],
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
