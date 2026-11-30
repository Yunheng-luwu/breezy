"use client";

import { useEffect, useState, useTransition } from "react";
import { Modal } from "@/components/ui/modal";
import { FavButton } from "@/components/favorite-button";
import { quickAddTodoAction } from "@/lib/actions";
import type { Acupoint } from "@/lib/data/acupoints";
import { cn } from "@/lib/utils";

/** 穴位 → 书法首字：圆底 + font-brush，中式韵味最浓
 *  取名字第一个字，特殊情况微调（如"三阴交"/"太阳穴"等避免重复或单字过弱） */
const ACU_CHAR: Record<string, string> = {
  太冲穴: "太",
  合谷穴: "合",
  膻中穴: "膻",
  内关穴: "内",
  神门穴: "神",
  三阴交: "阴", // 取"阴"避免和足三里同用"三"
  足三里: "足",
  风池穴: "风",
  太阳穴: "阳", // 取"阳"避免和太冲同用"太"
  百会穴: "百",
  期门穴: "期",
  涌泉穴: "涌",
};

/** 统一渲染穴位图标：圆形淡墨底 + 书法首字 */
function AcuIcon({
  name,
  className,
}: {
  name: string;
  className?: string;
}) {
  const ch = ACU_CHAR[name] ?? name[0] ?? "穴";
  return (
    <span
      className={cn(
        "flex h-14 w-14 items-center justify-center rounded-full bg-primary/10 font-brush text-4xl leading-none text-primary",
        className,
      )}
    >
      {ch}
    </span>
  );
}

const CATEGORIES = [
  { key: "stress", label: "压力爆表疏肝组" },
  { key: "neck", label: "久坐肩颈放松组" },
  { key: "sleep", label: "熬夜失眠安神组" },
  { key: "office", label: "办公放松随手按" },
];

/**
 * 穴位疏通：分类筛选 + 详情弹窗 + 加入今日待办
 * 对齐冻结版 loadAcupoints / openAcuDetail / acuToTodo
 */
export function AcupointGrid({
  acupoints,
  favorites,
  initialAcupoint,
}: {
  acupoints: Acupoint[];
  favorites: string[];
  /** 深链指定穴位：进入页面后自动切到对应分组并打开详情 */
  initialAcupoint?: string;
}) {
  const [cat, setCat] = useState("stress");
  const [detail, setDetail] = useState<Acupoint | null>(null);
  const [added, setAdded] = useState(false);
  const [pending, start] = useTransition();
  const favSet = new Set(favorites);

  useEffect(() => {
    if (!initialAcupoint) return;
    const point = acupoints.find((p) => p.name === initialAcupoint);
    if (!point) return;
    const group = (point.categories ?? []).find((k) =>
      CATEGORIES.some((c) => c.key === k),
    );
    if (group) setCat(group);
    setDetail(point);
    setAdded(false);
  }, [initialAcupoint, acupoints]);

  const list = acupoints.filter((p) => (p.categories ?? []).includes(cat));

  const addToTodo = (p: Acupoint) => {
    start(async () => {
      await quickAddTodoAction(
        `按揉${p.name}${p.duration ? " " + p.duration : ""}`,
      );
      setAdded(true);
    });
  };

  return (
    <>
      <div className="mb-4 flex flex-wrap gap-2">
        {CATEGORIES.map((c) => (
          <button
            key={c.key}
            type="button"
            onClick={() => setCat(c.key)}
            className={cn(
              "rounded-full border px-3 py-1 text-xs transition-colors",
              cat === c.key
                ? "border-primary bg-primary/10 text-primary"
                : "border-border text-muted-foreground hover:border-primary/50 hover:text-primary",
            )}
          >
            {c.label}
          </button>
        ))}
      </div>

      <div className="grid auto-rows-fr gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {list.map((p) => (
          <div
            key={p.name}
            role="button"
            tabIndex={0}
            onClick={() => {
              setDetail(p);
              setAdded(false);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                setDetail(p);
                setAdded(false);
              }
            }}
            className={cn(
              "group flex h-full cursor-pointer flex-col overflow-hidden rounded-xl border bg-card text-center transition-colors hover:border-primary",
              p.name === initialAcupoint && "border-primary ring-1 ring-primary/30",
            )}
          >
            {/* 图区：真实定位图小尺寸圆角缩略 + 柔和边框；无图时回退书法首字 */}
            <div className="flex h-28 items-center justify-center border-b border-border/60 bg-secondary/35">
              {p.image ? (
                <span className="overflow-hidden rounded-xl border border-primary/15 bg-white p-1 shadow-sm">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={p.image}
                    alt={`${p.name}定位图`}
                    loading="lazy"
                    className="h-20 w-20 rounded-lg object-cover"
                  />
                </span>
              ) : (
                <AcuIcon name={p.name} />
              )}
            </div>
            <div className="flex flex-1 flex-col p-4">
              <p className="font-semibold text-ink">{p.name}</p>
              {p.tag && (
                <span className="mx-auto mt-1 rounded-full bg-jade/10 px-2 py-0.5 text-[11px] text-jade">
                  {p.tag}
                </span>
              )}
              <p className="mt-2 line-clamp-2 flex-1 text-xs leading-relaxed text-muted-foreground">
                {p.effect}
              </p>
              <span className="mt-3 block w-full rounded-md border border-primary/30 py-1.5 text-xs text-primary transition-colors group-hover:bg-primary/5">
                开始按揉
              </span>
            </div>
          </div>
        ))}
      </div>

      {/* 穴位详情 */}
      <Modal
        open={!!detail}
        onClose={() => setDetail(null)}
        title={
          detail ? (
            <span className="flex items-center gap-2">
              {detail.name}
              {detail.tag && (
                <span className="rounded-full bg-primary/10 px-2 py-0.5 text-xs font-normal text-primary">
                  {detail.tag}
                </span>
              )}
            </span>
          ) : (
            ""
          )
        }
      >
        {detail && (
          <div className="space-y-3 text-sm">
            {detail.image && (
              <div className="overflow-hidden rounded-lg border border-border/60 bg-secondary/20">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={detail.image}
                  alt={`${detail.name}定位配图`}
                  className="mx-auto max-h-72 w-auto object-contain"
                />
              </div>
            )}
            {[
              ["功效", detail.effect],
              ["定位", detail.location_std || detail.location_easy],
              ["取穴", detail.location_easy],
              ["手法", detail.method],
              ["时长", detail.duration],
            ]
              .filter(([, v]) => v)
              .map(([label, value]) => (
                <div key={label} className="flex gap-3">
                  <span className="w-10 shrink-0 font-semibold text-ink">{label}</span>
                  <span className="text-muted-foreground">{value}</span>
                </div>
              ))}
            {detail.contraindication && (
              <p className="rounded-lg bg-destructive/5 p-3 text-xs text-muted-foreground">
                注意：{detail.contraindication}
              </p>
            )}
            <p className="text-xs text-muted-foreground">
              按揉以局部有酸胀感为度，皮肤破损处不按，孕期请先咨询医生。
            </p>
            <div className="flex items-center justify-between gap-3 pt-1">
              <FavButton
                type="acupoint"
                name={detail.name}
                meta={detail.tag ?? ""}
                active={favSet.has(detail.name)}
              />
              <button
                type="button"
                disabled={pending || added}
                onClick={() => addToTodo(detail)}
                className="rounded-md bg-primary px-4 py-2 text-sm text-primary-foreground transition-colors hover:bg-primary/90 disabled:opacity-60"
              >
                {added ? "已加入今日待办 ✓" : "加入今日待办"}
              </button>
            </div>
          </div>
        )}
      </Modal>
    </>
  );
}
