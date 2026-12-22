"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Bell } from "lucide-react";
import { cn } from "@/lib/utils";

interface NotifyItem {
  id: number;
  time: string;
}

interface TodoItem extends NotifyItem {
  text: string;
}

interface MedItem extends NotifyItem {
  name: string;
}

interface NotifyData {
  todos: TodoItem[];
  meds: MedItem[];
}

/** 播放提示音（钢琴 C5 连播 3 次），长辈也能听清 */
function playChime() {
  try {
    for (let i = 0; i < 3; i++) {
      setTimeout(() => {
        try {
          const a = new Audio("/audio/piano/C5.mp3");
          a.volume = 0.9;
          a.play().catch(() => {});
        } catch {
          /* 忽略音频播放失败 */
        }
      }, i * 380);
    }
  } catch {
    /* 忽略 */
  }
}

/** 触发一条到点提醒：系统通知 + 提示音 + 震动 */
function fireNotify(text: string) {
  if (typeof Notification !== "undefined" && Notification.permission === "granted") {
    try {
      new Notification("松序提醒", { body: `该做：${text} 了` });
    } catch {
      /* 忽略通知失败 */
    }
  }
  playChime();
  try {
    navigator.vibrate?.([400, 150, 400, 150, 400]);
  } catch {
    /* 忽略震动失败 */
  }
}

/** 全局提醒铃铛：今日待办 / 待服药物，每 30 秒轮询；到点自动提醒；支持拖动并记住位置 */
export function NotifyBell() {
  const [open, setOpen] = useState(false);
  const [data, setData] = useState<NotifyData>({ todos: [], meds: [] });
  const ref = useRef<HTMLDivElement>(null);
  /** 拖动后的固定定位（null 表示保持默认右上角） */
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null);
  const [vw, setVw] = useState(0);
  const dragRef = useRef({
    active: false,
    moved: false,
    dx: 0,
    dy: 0,
    sx: 0,
    sy: 0,
  });
  const suppressClickRef = useRef(false);
  /** 已提醒过的事项 id，避免重复响铃 */
  const notifiedRef = useRef<Set<number>>(new Set());
  /** 首次加载标记：首次只标记不发声，避免一进来就补响已过期事项 */
  const initedRef = useRef(false);

  const refreshAndCheck = useCallback(async () => {
    try {
      const r = await fetch("/api/notifications");
      const j = await r.json();
      if (!j?.ok || !j.data) return;
      setData(j.data);
      const now = new Date();
      const hhmm = `${String(now.getHours()).padStart(2, "0")}:${String(
        now.getMinutes(),
      ).padStart(2, "0")}`;
      const items: { id: number; text: string; time?: string }[] = [
        ...j.data.todos.map((t: TodoItem) => ({ id: t.id, text: t.text, time: t.time })),
        ...j.data.meds.map((m: MedItem) => ({ id: m.id, text: m.name, time: m.time })),
      ];
      const firstLoad = !initedRef.current;
      initedRef.current = true;
      for (const x of items) {
        if (x.time && x.time <= hhmm && !notifiedRef.current.has(x.id)) {
          notifiedRef.current.add(x.id);
          // 首次加载只标记不响：已过期的事项不补响，避免刷新骚扰
          if (!firstLoad) fireNotify(x.text);
        }
      }
    } catch {
      /* 忽略拉取失败 */
    }
  }, []);

  useEffect(() => {
    refreshAndCheck();
    // 请求系统通知权限；若浏览器静默拒绝，用户点击铃铛时会再请求
    if (typeof Notification !== "undefined" && Notification.permission === "default") {
      Notification.requestPermission().catch(() => {});
    }
    const id = setInterval(refreshAndCheck, 30000);
    return () => clearInterval(id);
  }, [refreshAndCheck]);

  // 恢复上次拖到的位置（越界时拉回视口内）
  useEffect(() => {
    if (typeof window === "undefined") return;
    setVw(window.innerWidth);
    try {
      const raw = window.localStorage.getItem("notify-bell-pos");
      if (raw) {
        const p = JSON.parse(raw) as { x?: number; y?: number };
        if (typeof p.x === "number" && typeof p.y === "number") {
          setPos({
            x: Math.min(Math.max(p.x, 8), window.innerWidth - 48),
            y: Math.min(Math.max(p.y, 8), window.innerHeight - 48),
          });
        }
      }
    } catch {
      /* 忽略损坏的本地缓存 */
    }
    const onResize = () => setVw(window.innerWidth);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  useEffect(() => {
    if (!open) return;
    const onDocClick = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("click", onDocClick);
    return () => document.removeEventListener("click", onDocClick);
  }, [open]);

  const clamp = (v: number, max: number) => Math.min(Math.max(v, 8), max);

  const onPointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    dragRef.current = {
      active: true,
      moved: false,
      dx: e.clientX - rect.left,
      dy: e.clientY - rect.top,
      sx: e.clientX,
      sy: e.clientY,
    };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const onPointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    const d = dragRef.current;
    if (!d.active) return;
    // 位移超过 3px 才视为拖动，避免误伤点击
    if (!d.moved && Math.abs(e.clientX - d.sx) + Math.abs(e.clientY - d.sy) <= 3) {
      return;
    }
    d.moved = true;
    setPos({
      x: clamp(e.clientX - d.dx, window.innerWidth - 48),
      y: clamp(e.clientY - d.dy, window.innerHeight - 48),
    });
  };

  const onPointerUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    const d = dragRef.current;
    if (!d.active) return;
    d.active = false;
    e.currentTarget.releasePointerCapture?.(e.pointerId);
    if (d.moved) {
      suppressClickRef.current = true;
      setPos((p) => {
        if (p) {
          try {
            window.localStorage.setItem("notify-bell-pos", JSON.stringify(p));
          } catch {
            /* 隐私模式下忽略 */
          }
        }
        return p;
      });
    }
  };

  const count = data.todos.length + data.meds.length;
  // 弹窗展开方向：靠近右边界时向左展开，否则向右
  const popupRight = pos ? pos.x + 8 + 288 > (vw || 1024) : true;

  return (
    <div
      ref={ref}
      className="fixed z-40"
      style={pos ? { left: pos.x, top: pos.y } : { right: 20, top: 20 }}
    >
      <button
        type="button"
        aria-label="今日提醒（可拖动）"
        title="可拖动调整位置"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onClick={() => {
          if (suppressClickRef.current) {
            suppressClickRef.current = false;
            return;
          }
          // 在用户手势内请求通知权限，授权成功率更高
          if (typeof Notification !== "undefined" && Notification.permission === "default") {
            Notification.requestPermission().catch(() => {});
          }
          setOpen((v) => !v);
        }}
        className="relative flex h-10 w-10 cursor-grab touch-none items-center justify-center rounded-full border bg-card shadow transition-colors hover:border-primary active:cursor-grabbing"
      >
        <Bell className="h-5 w-5 text-ink" />
        {count > 0 && (
          <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-500 px-1 text-[10px] font-bold text-white">
            {count}
          </span>
        )}
      </button>

      {open && (
        <div
          className={cn(
            "absolute mt-2 w-72 rounded-lg border bg-card p-4 shadow-lg",
            popupRight ? "right-0" : "left-0",
          )}
        >
          {count === 0 ? (
            <p className="py-3 text-center text-sm text-muted-foreground">
              今日事项都完成啦 🌿
            </p>
          ) : (
            <div className="space-y-4">
              {data.todos.length > 0 && (
                <div>
                  <p className="mb-2 text-xs font-semibold text-ink">今日待办</p>
                  <ul className="space-y-1.5">
                    {data.todos.map((t) => (
                      <li key={t.id} className="flex items-center gap-2 text-sm">
                        <span className="flex-1 truncate text-muted-foreground">
                          {t.text}
                        </span>
                        {t.time && (
                          <span className="shrink-0 text-xs text-muted-foreground">
                            {t.time}
                          </span>
                        )}
                        <Link
                          href="/rhythm"
                          onClick={() => setOpen(false)}
                          className="shrink-0 text-xs text-primary hover:underline"
                        >
                          去处理 →
                        </Link>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {data.meds.length > 0 && (
                <div>
                  <p className="mb-2 text-xs font-semibold text-ink">待服药物</p>
                  <ul className="space-y-1.5">
                    {data.meds.map((m) => (
                      <li key={m.id} className="flex items-center gap-2 text-sm">
                        <span className="flex-1 truncate text-muted-foreground">
                          {m.name}
                        </span>
                        {m.time && (
                          <span className="shrink-0 text-xs text-muted-foreground">
                            {m.time}
                          </span>
                        )}
                        <Link
                          href="/record"
                          onClick={() => setOpen(false)}
                          className="shrink-0 text-xs text-primary hover:underline"
                        >
                          去处理 →
                        </Link>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
