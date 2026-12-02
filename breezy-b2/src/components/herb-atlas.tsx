"use client";

import { useMemo, useState } from "react";
import { Modal } from "@/components/ui/modal";
import type { Herb } from "@/lib/data/herbs";
import { cn } from "@/lib/utils";

/**
 * 本草图鉴（中药 / 药膳 / 食材 三页签，带实物图）
 * 对齐冻结版 openHerbAtlas / switchAtlasTab / open*Detail
 * 图片为本地化 WebP：public/img/herbs|food|soups，缺失时以 emoji 兜底
 */

export interface AtlasSoup {
  name: string;
  effect?: string;
  ingredients?: string;
  method?: string;
  suitable?: string;
  contraindication?: string;
  frequency?: string;
  note?: string;
}

export interface AtlasFood {
  emoji: string;
  tag: string;
  desc: string;
  tip?: string;
}

const TABS = [
  { key: "herb", label: "中药" },
  { key: "soup", label: "药膳" },
  { key: "tea", label: "茶饮" },
  { key: "dish", label: "膳食" },
] as const;

type TabKey = (typeof TABS)[number]["key"];

// 茶饮：foodLib 前 8 项为花草茶/谷物茶，属于冲泡饮品，不归入食材
const TEA_RANGE = { from: 0, to: 8 };

// 食材分组：顺序与 foodLib 键顺序严格一致（图片按索引对应）
const FOOD_GROUPS = [
  { title: "🍚 主食粥饭", from: 8, to: 16 },
  { title: "🥬 蔬菜", from: 16, to: 23 },
  { title: "🍎 水果", from: 23, to: 31 },
];

const pad2 = (n: number) => String(n).padStart(2, "0");
// 图片编号与数据同一套下标（00 对应第 1 项），和冻结版 pad2(index) 一致
const herbImg = (i: number) => `/img/herbs/${pad2(i)}.webp`;
const foodImg = (i: number) => `/img/food/${pad2(i)}.webp`;
const soupImg = (i: number) => `/img/soups/${i + 1}.webp`;

/** 图片加载失败自动退化为 emoji 占位块 */
function AtlasImg({
  src,
  emoji,
  alt,
  className,
}: {
  src: string;
  emoji: string;
  alt: string;
  className?: string;
}) {
  const [failed, setFailed] = useState(false);
  if (failed) {
    return (
      <div
        className={cn(
          "flex items-center justify-center bg-accent/50 text-3xl",
          className,
        )}
      >
        {emoji}
      </div>
    );
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt={alt}
      loading="lazy"
      onError={() => setFailed(true)}
      className={cn("object-cover", className)}
    />
  );
}

/** 药膳卡片上的小标签：取功效第一段 */
function soupTag(effect?: string) {
  return String(effect || "").replace(/[。；]$/, "").split(/[，,]/)[0] || "调养药膳";
}

type Detail =
  | { kind: "herb"; data: Herb; emoji: string; img: string; tag: string }
  | { kind: "food"; data: AtlasFood; name: string; img: string; tag: string }
  | { kind: "soup"; data: AtlasSoup; img: string; tag: string };

function AtlasPanel({
  herbs,
  foodLib,
  soups,
  initialTab = "herb",
  initialSoupIndex,
  initialHerbIndex,
  initialFoodName,
}: {
  herbs: Herb[];
  foodLib: Record<string, AtlasFood>;
  soups: AtlasSoup[];
  initialTab?: TabKey;
  /** 直接打开第 N 款药膳的详情 */
  initialSoupIndex?: number;
  /** 直接打开第 N 味中药的详情 */
  initialHerbIndex?: number;
  /** 直接打开某味茶饮 / 食材的详情 */
  initialFoodName?: string;
}) {
  const [tab, setTab] = useState<TabKey>(initialTab);
  const [detail, setDetail] = useState<Detail | null>(() => {
    if (initialHerbIndex != null) {
      const h = herbs[initialHerbIndex];
      if (h) {
        return {
          kind: "herb",
          data: h,
          emoji: h.emoji || "🌿",
          img: herbImg(initialHerbIndex),
          tag: h.effect,
        };
      }
    }
    if (initialFoodName) {
      const f = foodLib[initialFoodName];
      if (f) {
        return {
          kind: "food",
          data: f,
          name: initialFoodName,
          img: foodImg(Object.keys(foodLib).indexOf(initialFoodName)),
          tag: f.tag,
        };
      }
    }
    const s = initialSoupIndex != null ? soups[initialSoupIndex] : undefined;
    if (!s) return null;
    return {
      kind: "soup",
      data: s,
      img: soupImg(initialSoupIndex as number),
      tag: soupTag(s.effect),
    };
  });
  const foodNames = useMemo(() => Object.keys(foodLib), [foodLib]);
  const teaNames = useMemo(
    () => foodNames.slice(TEA_RANGE.from, TEA_RANGE.to),
    [foodNames],
  );

  const cards = (items: React.ReactNode[]) => (
    <div className="grid grid-cols-3 gap-3 sm:grid-cols-4 md:grid-cols-6">
      {items}
    </div>
  );

  const card = (
    key: string,
    src: string,
    emoji: string,
    name: string,
    tag: string,
    onClick: () => void,
  ) => (
    <button
      key={key}
      type="button"
      onClick={onClick}
      className="group overflow-hidden rounded-xl border border-primary/15 bg-card text-left transition-colors hover:border-primary/50"
    >
      <AtlasImg
        src={src}
        emoji={emoji}
        alt={name}
        className="aspect-square w-full transition-transform duration-300 group-hover:scale-[1.03]"
      />
      <div className="px-2 py-1.5">
        <p className="truncate text-[13px] font-medium text-ink">{name}</p>
        <p className="truncate text-[11px] text-muted-foreground">{tag}</p>
      </div>
    </button>
  );

  /** 食材/茶饮共用的卡片渲染（图片下标与 foodLib 全局顺序一致） */
  const foodCards = (names: string[]) =>
    cards(
      names.map((name) => {
        const f = foodLib[name];
        const j = foodNames.indexOf(name);
        return card(name, foodImg(j), f.emoji, name, f.tag, () =>
          setDetail({
            kind: "food",
            data: f,
            name,
            img: foodImg(j),
            tag: f.tag,
          }),
        );
      }),
    );

  return (
    <div className="space-y-4">
      {/* 页签 */}
      <div className="flex gap-1 rounded-full bg-muted/60 p-1">
        {TABS.map((t) => (
          <button
            key={t.key}
            type="button"
            onClick={() => setTab(t.key)}
            className={cn(
              "flex-1 rounded-full py-2 text-sm transition-colors",
              tab === t.key
                ? "bg-primary font-semibold text-primary-foreground"
                : "text-muted-foreground hover:text-ink",
            )}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === "herb" &&
        cards(
          herbs.map((h, i) =>
            card(
              h.name,
              herbImg(i),
              h.emoji || "🌿",
              h.name,
              h.effect,
              () =>
                setDetail({
                  kind: "herb",
                  data: h,
                  emoji: h.emoji || "🌿",
                  img: herbImg(i),
                  tag: h.effect,
                }),
            ),
          ),
        )}

      {tab === "soup" &&
        (soups.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">
            药膳数据暂时不可用，请稍后再试。
          </p>
        ) : (
          cards(
            soups.map((s, i) =>
              card(
                s.name,
                soupImg(i),
                "🍲",
                s.name,
                soupTag(s.effect),
                () =>
                  setDetail({
                    kind: "soup",
                    data: s,
                    img: soupImg(i),
                    tag: soupTag(s.effect),
                  }),
              ),
            ),
          )
        ))}

      {tab === "tea" &&
        (teaNames.length ? (
          <div className="space-y-1">
            <p className="mb-2 mt-1 text-xs text-muted-foreground">
              花草茶与谷物茶，日常代茶饮，适量为宜
            </p>
            {foodCards(teaNames)}
          </div>
        ) : (
          <p className="py-6 text-center text-sm text-muted-foreground">
            茶饮数据暂时不可用，请稍后再试。
          </p>
        ))}

      {tab === "dish" && (
        <div className="space-y-1">
          {FOOD_GROUPS.map((g) => {
            const names = foodNames.slice(g.from, g.to);
            if (!names.length) return null;
            return (
              <div key={g.title}>
                <p className="mb-2 mt-3 text-sm font-semibold text-ink">
                  {g.title}
                  <span className="ml-2 text-xs font-normal text-muted-foreground">
                    {names.length} 项
                  </span>
                </p>
                {foodCards(names)}
              </div>
            );
          })}
        </div>
      )}

      {/* 详情 */}
      <Modal
        open={!!detail}
        onClose={() => setDetail(null)}
        title={detail ? detailLabel(detail) : ""}
      >
        {detail && (
          <div className="space-y-4 text-sm">
            <div className="text-center">
              <AtlasImg
                src={detail.img}
                emoji={"emoji" in detail ? detail.emoji : "🍲"}
                alt=""
                className="mx-auto h-40 w-40 rounded-2xl shadow-md"
              />
              <span className="mt-3 inline-block rounded-full bg-primary/10 px-3 py-1 text-xs text-primary">
                {detail.tag}
              </span>
            </div>
            {detail.kind === "herb" && (
              <>
                <Field label="性味归经" text={detail.data.nature} />
                <Field label="功效描述" text={detail.data.desc} />
                <Field label="常见用法" text={detail.data.usage} />
              </>
            )}
            {detail.kind === "food" && (
              <>
                <Field label="食材介绍" text={detail.data.desc} />
                {detail.data.tip && (
                  <Field label="食用提示" text={detail.data.tip} />
                )}
              </>
            )}
            {detail.kind === "soup" && (
              <>
                <Field
                  label="功效"
                  text={String(detail.data.effect || "").replace(
                    /^[^，,]*[，,]/,
                    "",
                  )}
                />
                <Field label="材料" text={detail.data.ingredients} />
                <Field label="做法" text={detail.data.method} />
                <Field label="适用" text={detail.data.suitable} />
                <Field label="禁忌" text={detail.data.contraindication} />
                <Field label="建议频率" text={detail.data.frequency} />
              </>
            )}
            <p className="rounded-lg bg-destructive/5 p-3 text-xs text-muted-foreground">
              {detail.kind === "soup"
                ? detail.data.note ||
                  "药膳使用请咨询中医师，孕妇、儿童及慢性病患者遵医嘱。"
                : "以上内容仅供养生科普参考，不构成医疗建议；体质特殊、孕期或正在服药者，请先咨询医师或药师。"}
            </p>
          </div>
        )}
      </Modal>
    </div>
  );
}

function detailLabel(d: Detail) {
  if (d.kind === "food") return d.name;
  return d.data.name;
}

function Field({ label, text }: { label: string; text?: string }) {
  return (
    <div>
      <p className="font-semibold text-ink">{label}</p>
      <p className="mt-1 text-muted-foreground">{text || "—"}</p>
    </div>
  );
}

/** 首页：今日精选 8 味（带图）+ 查看全部 */
export function HerbAtlas({
  herbs,
  foodLib,
  soups,
}: {
  herbs: Herb[];
  foodLib: Record<string, AtlasFood>;
  soups: AtlasSoup[];
}) {
  const [open, setOpen] = useState(false);

  const daily = useMemo(() => {
    const now = new Date();
    const doy = Math.floor(
      (now.getTime() - new Date(now.getFullYear(), 0, 0).getTime()) / 86400000,
    );
    const n = herbs.length;
    const pick: Array<{ herb: Herb; idx: number }> = [];
    for (let i = 0; i < Math.min(8, n); i++) {
      const idx = (doy + i) % n;
      pick.push({ herb: herbs[idx], idx });
    }
    return pick;
  }, [herbs]);

  const todayLabel = useMemo(() => {
    const d = new Date();
    return `今日精选 · ${d.getMonth() + 1}月${d.getDate()}日`;
  }, []);

  return (
    <>
      <div className="mb-4 flex items-center justify-between">
        <h2 className="font-brush text-2xl font-bold text-ink">
          中药图鉴 · 疏肝养身
        </h2>
        <div className="flex items-center gap-2">
          <span className="rounded-full bg-primary/10 px-2.5 py-0.5 text-xs text-primary">
            {todayLabel}
          </span>
          <button
            type="button"
            onClick={() => setOpen(true)}
            className="text-sm text-primary hover:underline"
          >
            查看全部 →
          </button>
        </div>
      </div>
      <div className="grid grid-cols-4 gap-3 md:grid-cols-8">
        {daily.map(({ herb, idx }) => (
          <div key={herb.name} className="text-center">
            <AtlasImg
              src={herbImg(idx)}
              emoji={herb.emoji || "🌿"}
              alt={herb.name}
              className="aspect-square w-full rounded-lg border border-primary/15"
            />
            <p className="mt-1 truncate text-sm font-medium text-ink">
              {herb.name}
            </p>
            <p className="truncate text-xs text-muted-foreground">
              {herb.effect}
            </p>
          </div>
        ))}
      </div>

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="本草图鉴"
        wide
      >
        <p className="mb-4 text-sm text-muted-foreground">
          日常调理以「药食同源」为原则，适量为宜；体质特殊或正在服药者，请先咨询医师。
        </p>
        <AtlasPanel herbs={herbs} foodLib={foodLib} soups={soups} />
      </Modal>
    </>
  );
}

/** 饮食页：本草图鉴精选（中药 / 药膳 / 茶饮 / 膳食 各取一两款，一排图片 + 查看全部） */
export function SoupAtlasSection({
  herbs,
  foodLib,
  soups,
}: {
  herbs: Herb[];
  foodLib: Record<string, AtlasFood>;
  soups: AtlasSoup[];
}) {
  const [open, setOpen] = useState(false);
  const [pick, setPick] = useState<{
    tab: TabKey;
    herbIndex?: number;
    soupIndex?: number;
    foodName?: string;
  } | null>(null);

  const foodNames = Object.keys(foodLib);
  const teaNames = foodNames.slice(TEA_RANGE.from, TEA_RANGE.to);
  // 膳食：主食粥饭分组的前两款
  const dishNames = foodNames.slice(FOOD_GROUPS[0].from, FOOD_GROUPS[0].from + 2);

  interface PreviewItem {
    key: string;
    name: string;
    tag: string;
    img: string;
    emoji: string;
    tab: TabKey;
    herbIndex?: number;
    soupIndex?: number;
    foodName?: string;
  }

  // 精选配比：药膳 2、膳食 2、茶饮 1、中药 1，四类都有且主次分明
  const preview: PreviewItem[] = [
    ...soups.slice(0, 2).map((s, i) => ({
      key: `soup-${s.name}`,
      name: s.name,
      tag: soupTag(s.effect),
      img: soupImg(i),
      emoji: "🍲",
      tab: "soup" as TabKey,
      soupIndex: i,
    })),
    ...dishNames.map((name) => ({
      key: `dish-${name}`,
      name,
      tag: foodLib[name].tag,
      img: foodImg(foodNames.indexOf(name)),
      emoji: foodLib[name].emoji,
      tab: "dish" as TabKey,
      foodName: name,
    })),
    ...teaNames.slice(0, 1).map((name) => ({
      key: `tea-${name}`,
      name,
      tag: foodLib[name].tag,
      img: foodImg(foodNames.indexOf(name)),
      emoji: foodLib[name].emoji,
      tab: "tea" as TabKey,
      foodName: name,
    })),
    ...herbs.slice(0, 1).map((h, i) => ({
      key: `herb-${h.name}`,
      name: h.name,
      tag: h.effect,
      img: herbImg(i),
      emoji: h.emoji || "🌿",
      tab: "herb" as TabKey,
      herbIndex: i,
    })),
  ];

  if (!preview.length) return null;
  // 四大板块用不同的淡雅底色区分：中药青、药膳朱、茶饮赭、膳食米
  const TAB_TINT: Record<TabKey, string> = {
    herb: "bg-jade/[0.08] border-jade/20",
    soup: "bg-primary/[0.07] border-primary/20",
    tea: "bg-cinnabar/[0.06] border-cinnabar/20",
    dish: "bg-secondary/70 border-border",
  };
  // 同类型共享一块背景：按 tab 分组，组内卡片不再各自着色
  const tabOrder: TabKey[] = ["soup", "dish", "tea", "herb"];
  const groups = tabOrder
    .map((tab) => ({ tab, items: preview.filter((p) => p.tab === tab) }))
    .filter((g) => g.items.length > 0);
  // 列数跟随实际数量，避免最后一排右侧留空
  const colsCls =
    preview.length <= 4
      ? "md:grid-cols-4"
      : preview.length <= 6
        ? "md:grid-cols-6"
        : "md:grid-cols-8";

  return (
    <>
      <div className="mb-4 flex items-center justify-between">
        <div>
          <h2 className="font-brush text-2xl font-bold text-ink">本草图鉴</h2>
          <p className="mt-1 text-xs text-muted-foreground">
            中药 · 药膳 · 茶饮 · 膳食，点开看材料与做法
          </p>
        </div>
        <div className="flex items-center gap-2">
          <span className="rounded-full bg-primary/10 px-2.5 py-0.5 text-xs text-primary">
            涵盖四大板块
          </span>
          <button
            type="button"
            onClick={() => {
              setPick(null);
              setOpen(true);
            }}
            className="text-sm text-primary hover:underline"
          >
            查看全部 →
          </button>
        </div>
      </div>
      <div className={cn("grid grid-cols-2 gap-3 sm:grid-cols-3", colsCls)}>
        {groups.map((g) => {
          const span = g.items.length;
          const spanCls = span >= 2 ? "col-span-2" : "col-span-1";
          const innerCols =
            span <= 1 ? "grid-cols-1" : span === 2 ? "grid-cols-2" : "grid-cols-3";
          return (
            <div
              key={g.tab}
              className={cn(
                "rounded-xl border p-2 transition-colors",
                TAB_TINT[g.tab],
                spanCls,
              )}
            >
              <div className={cn("grid gap-2", innerCols)}>
                {g.items.map((p) => (
                  <button
                    key={p.key}
                    type="button"
                    onClick={() => {
                      setPick({
                        tab: p.tab,
                        herbIndex: p.herbIndex,
                        soupIndex: p.soupIndex,
                        foodName: p.foodName,
                      });
                      setOpen(true);
                    }}
                    className="group rounded-lg p-1 text-center transition-colors hover:bg-white/50"
                  >
                    <AtlasImg
                      src={p.img}
                      emoji={p.emoji}
                      alt={p.name}
                      className="aspect-square w-full rounded-lg transition-transform duration-300 group-hover:scale-[1.03]"
                    />
                    <p className="mt-1 truncate text-sm font-medium text-ink">{p.name}</p>
                    <p className="truncate text-xs text-muted-foreground">{p.tag}</p>
                  </button>
                ))}
              </div>
            </div>
          );
        })}
      </div>
      <Modal open={open} onClose={() => setOpen(false)} title="本草图鉴" wide>
        <p className="mb-4 text-sm text-muted-foreground">
          日常调理以「药食同源」为原则，适量为宜；体质特殊或正在服药者，请先咨询医师。
        </p>
        <AtlasPanel
          key={pick ? `${pick.tab}-${pick.herbIndex ?? pick.soupIndex ?? pick.foodName}` : "all"}
          herbs={herbs}
          foodLib={foodLib}
          soups={soups}
          initialTab={pick?.tab ?? "herb"}
          initialSoupIndex={pick?.soupIndex}
          initialHerbIndex={pick?.herbIndex}
          initialFoodName={pick?.foodName}
        />
      </Modal>
    </>
  );
}
