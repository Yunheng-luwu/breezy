"use client";

import { useState } from "react";
import { Check, Palette } from "lucide-react";
import { Modal } from "@/components/ui/modal";
import { useTheme } from "@/components/theme-provider";
import { cn } from "@/lib/utils";

/** 主题中心弹窗：预览效果 + 主题卡片，选中即生效并自动保存 */
export function ThemeCenter({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const { theme, themes, setTheme } = useTheme();
  const [depth, setDepth] = useState(60);

  return (
    <Modal open={open} onClose={onClose} title="主题中心" wide>
      <p className="mb-4 text-xs text-muted-foreground">
        选择喜欢的配色，立即生效并自动保存。主题会同时作用于页面底色、按钮、标签与卡片。
      </p>

      {/* 预览效果：全部使用语义类，切换主题时实时变色 */}
      <div className="mb-5 rounded-xl border bg-card/60 p-4">
        <p className="mb-3 text-xs font-medium text-muted-foreground">
          预览效果 · 拖动滑块调节演示浓度
        </p>
        <div
          className="flex flex-wrap items-center gap-4"
          style={{ filter: `saturate(${depth}%)` }}
        >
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
      </div>

      <p className="mt-5 text-center text-[11px] text-muted-foreground">
        共 {themes.length} 套主题 · 选择后即时生效，刷新页面保持不变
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
