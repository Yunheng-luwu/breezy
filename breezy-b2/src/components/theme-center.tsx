"use client";

import { useEffect, useState } from "react";
import { Check, Palette, RotateCcw, X } from "lucide-react";
import { Modal } from "@/components/ui/modal";
import { useTheme } from "@/components/theme-provider";
import { PALETTE_ITEMS, hslTripleToHex } from "@/lib/theme";
import { cn } from "@/lib/utils";

/** 主题中心弹窗：预览效果 + 主题卡片，选中即生效并自动保存 */
export function ThemeCenter({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const { theme, themes, setTheme, depth, setDepth, custom, setCustomColor, clearCustom } =
    useTheme();

  // 取色器面板是否展开（点击「自定义颜色」卡片切换）
  const [customOpen, setCustomOpen] = useState(false);
  // 回显取色器当前色：从 computed style 读生效中的 HSL 变量并转 hex（含自定义覆盖）
  const [currentHex, setCurrentHex] = useState<Record<string, string>>({});
  useEffect(() => {
    if (typeof window === "undefined") return;
    const cs = getComputedStyle(document.documentElement);
    const map: Record<string, string> = {};
    for (const it of PALETTE_ITEMS) {
      const triple = cs.getPropertyValue(it.vars[0]).trim();
      map[it.key] = hslTripleToHex(triple) ?? "#000000";
    }
    setCurrentHex(map);
  }, [custom, theme]);

  return (
    <Modal open={open} onClose={onClose} title="主题中心" wide>
      <p className="mb-4 text-xs text-muted-foreground">
        选择喜欢的配色，立即生效并自动保存。主题会同时作用于页面底色、按钮、标签与卡片。
      </p>

      {/* 预览效果：全部使用语义类，切换主题时实时变色 */}
      <div className="mb-5 rounded-xl border bg-card/60 p-4">
        <p className="mb-3 text-xs font-medium text-muted-foreground">
          拖动滑块调节全站颜色浓度（即时生效，自动保存）
        </p>
        <div className="flex flex-wrap items-center gap-4">
          <button
            type="button"
            className="rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground shadow-sm"
          >
            主要按钮
          </button>
          <button
            type="button"
            className="rounded-lg border bg-secondary px-4 py-2 text-sm font-medium text-secondary-foreground"
          >
            次要按钮
          </button>
          <span className="rounded-full bg-primary/15 px-3 py-1 text-xs font-medium text-primary">
            标签
          </span>
          <span className="rounded-full bg-accent px-3 py-1 text-xs font-medium text-accent-foreground">
            标记
          </span>
          <div className="flex items-center gap-2">
            <input
              type="range"
              min={0}
              max={100}
              value={depth}
              onChange={(e) => setDepth(Number(e.target.value))}
              className="h-1.5 w-32 cursor-pointer accent-primary"
              aria-label="演示浓度"
            />
            <span className="w-9 text-xs tabular-nums text-muted-foreground">
              {depth}%
            </span>
          </div>
        </div>
      </div>

      {/* 主题卡片 */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
        {themes.map((t) => {
          const active = theme === t.value;
          return (
            <button
              key={t.value}
              type="button"
              onClick={() => setTheme(t.value)}
              className={cn(
                "group relative overflow-hidden rounded-xl border-2 bg-card text-left transition-all",
                active
                  ? "border-primary shadow-md ring-2 ring-primary/30"
                  : "border-border hover:border-primary/50 hover:shadow-sm",
              )}
            >
              {/* 三色预览条 */}
              <div className="flex h-12 w-full">
                {t.swatches.map((c, i) => (
                  <div
                    key={i}
                    className="flex-1"
                    style={{ backgroundColor: c }}
                  />
                ))}
              </div>
              <div className="p-3">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-semibold text-ink">
                    {t.label}
                  </span>
                  {active && (
                    <span className="flex h-5 w-5 items-center justify-center rounded-full bg-primary text-primary-foreground">
                      <Check className="h-3 w-3" />
                    </span>
                  )}
                </div>
                <p className="mt-0.5 text-[11px] text-muted-foreground">
                  {active ? "使用中" : t.desc}
                </p>
              </div>
            </button>
          );
        })}

        {/* 自定义颜色入口卡片（最后一格）：点击展开取色器 */}
        <button
          type="button"
          onClick={() => setCustomOpen((v) => !v)}
          className={cn(
            "group relative overflow-hidden rounded-xl border-2 bg-card text-left transition-all",
            customOpen
              ? "border-primary shadow-md ring-2 ring-primary/30"
              : "border-border hover:border-primary/50 hover:shadow-sm",
          )}
        >
          <div
            className="flex h-12 w-full items-center justify-center"
            style={{
              background:
                "linear-gradient(90deg,#7C5CFF 0%,#FF6B9D 50%,#FF9500 100%)",
            }}
          >
            <span className="flex h-7 w-7 items-center justify-center rounded-full bg-white/85 text-primary shadow-sm">
              <Palette className="h-4 w-4" />
            </span>
          </div>
          <div className="p-3">
            <div className="flex items-center justify-between">
              <span className="text-sm font-semibold text-ink">自定义颜色</span>
              {customOpen && (
                <span className="flex h-5 w-5 items-center justify-center rounded-full bg-primary text-primary-foreground">
                  <Check className="h-3 w-3" />
                </span>
              )}
            </div>
            <p className="mt-0.5 text-[11px] text-muted-foreground">
              {Object.keys(custom).length > 0
                ? `已自定义 ${Object.keys(custom).length} 项`
                : "自由取色 · 覆盖当前主题"}
            </p>
          </div>
        </button>
      </div>

      {/* 取色器面板：点击「自定义颜色」卡片后展开 */}
      {customOpen && (
        <div className="mt-3 rounded-xl border bg-card/60 p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-medium text-muted-foreground">
              取色即生效并自动保存，覆盖当前主题；背景类颜色的文字会自动适配深浅
            </p>
            {Object.keys(custom).length > 0 && (
              <button
                type="button"
                onClick={clearCustom}
                className="inline-flex items-center gap-1 rounded-md border border-border bg-background px-2 py-1 text-[11px] text-muted-foreground transition-colors hover:text-primary"
              >
                <RotateCcw className="h-3 w-3" />
                恢复主题默认
              </button>
            )}
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {PALETTE_ITEMS.map((it) => {
              const hex = currentHex[it.key] ?? "#000000";
              const overridden = !!custom[it.key];
              return (
                <div
                  key={it.key}
                  className={cn(
                    "flex items-center gap-3 rounded-lg border bg-background/60 px-3 py-2",
                    overridden ? "border-primary/40" : "border-border",
                  )}
                >
                  <label
                    className="relative h-7 w-7 shrink-0 cursor-pointer rounded-md border border-border shadow-sm"
                    style={{ backgroundColor: hex }}
                    title="点击取色"
                  >
                    <input
                      type="color"
                      value={hex}
                      onChange={(e) => setCustomColor(it.key, e.target.value)}
                      className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                      aria-label={`自定义${it.label}`}
                    />
                  </label>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-medium text-foreground">
                      {it.label}
                      {it.hint && (
                        <span className="ml-1.5 text-[10px] font-normal text-muted-foreground">
                          {it.hint}
                        </span>
                      )}
                    </p>
                    <p className="text-[10px] tabular-nums text-muted-foreground">{hex}</p>
                  </div>
                  {overridden && (
                    <button
                      type="button"
                      onClick={() => setCustomColor(it.key, null)}
                      className="shrink-0 rounded p-1 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                      title="清除此项，恢复主题默认"
                      aria-label={`清除${it.label}自定义`}
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      <p className="mt-5 text-center text-[11px] text-muted-foreground">
        共 {themes.length} 套主题 · 支持自定义颜色 · 即时生效，刷新保持不变
      </p>
    </Modal>
  );
}

/** 入口按钮：点开主题中心（在 sidebar / 个人中心复用） */
export function ThemePickerButton({
  className,
  label = "主题",
}: {
  className?: string;
  label?: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={cn(
          "inline-flex items-center gap-1.5 text-sm text-muted-foreground transition-colors hover:text-primary",
          className,
        )}
      >
        <Palette className="h-4 w-4" />
        {label}
      </button>
      <ThemeCenter open={open} onClose={() => setOpen(false)} />
    </>
  );
}
