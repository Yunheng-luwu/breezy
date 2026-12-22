import Link from "next/link";
import { Card, CardContent } from "@/components/ui/card";
import { query } from "@/lib/db";
import { PageHero } from "@/components/page-hero";
import { cn } from "@/lib/utils";
import { RankList, type RankRow } from "./rank-list";

export const dynamic = "force-dynamic";

const CATS = [
  { key: "all", label: "全部" },
  { key: "baduanjin", label: "八段锦" },
  { key: "stretch", label: "疏肝拉伸" },
  { key: "office", label: "办公室微动" },
] as const;

type ScoreRow = RankRow;

export default async function RankPage({
  searchParams,
}: {
  searchParams?: { cat?: string };
}) {
  const cat = searchParams?.cat ?? "all";
  const validCat = CATS.some((c) => c.key === cat) ? cat : "all";

  const where = validCat === "all" ? "" : "WHERE ps.category = ?";
  const all = await query<ScoreRow>(
    `SELECT ps.user_id AS userId, ps.action, ps.category, ps.score, ps.reps,
            DATE_FORMAT(ps.created_at, '%m-%d') AS date,
            COALESCE(u.name, '松友') AS user
     FROM practice_scores ps
     LEFT JOIN users u ON u.id = ps.user_id
     ${where}
     ORDER BY ps.score DESC, ps.reps DESC, ps.created_at DESC
     LIMIT 500`,
    validCat === "all" ? [] : [validCat],
  );
  // 去重：每个用户每个动作只保留最佳成绩（分数最高；同分取次数最多），避免 1/3/5 次中间记录刷屏
  const best = new Map<string, ScoreRow>();
  for (const r of all) {
    const key = `${r.userId}__${r.action}`;
    const ex = best.get(key);
    if (!ex || r.score > ex.score || (r.score === ex.score && r.reps > ex.reps)) {
      best.set(key, r);
    }
  }
  const rows = Array.from(best.values())
    .sort((a, b) => b.score - a.score || b.reps - a.reps)
    .slice(0, 8);

  return (
    <div className="space-y-6">
      <PageHero
        img="/img/banners/rank.jpg"
        title="排行榜"
        subtitle="登录后完成 AI 跟练，成绩自动计入排行榜 · 每人每动作取最高分 · 点击记录可查看详情"
      />

      {/* 分类 tab */}
      <div className="flex flex-wrap gap-2">
        {CATS.map((c) => (
          <Link
            key={c.key}
            href={`/rank?cat=${c.key}`}
            className={cn(
              "rounded-full border px-4 py-1.5 text-sm transition",
              validCat === c.key
                ? "border-primary bg-primary text-primary-foreground"
                : "border-border bg-card text-muted-foreground hover:border-primary/50 hover:text-ink",
            )}
          >
            {c.label}
          </Link>
        ))}
      </div>

      <Card>
        <CardContent className="pt-6">
          {rows.length === 0 ? (
            <div className="py-10 text-center">
              <p className="text-sm text-muted-foreground">
                该分类暂无成绩，快来打第一个分～
              </p>
              <Link
                href="/practice/baduanjin?ai=1"
                className="mt-4 inline-block rounded-lg bg-primary px-5 py-2 text-sm font-medium text-primary-foreground transition hover:bg-primary/90"
              >
                开始 AI 跟练
              </Link>
            </div>
          ) : (
            <>
              <p className="mb-3 text-xs text-muted-foreground">
                点击任意一条记录，查看该动作的练习详情
              </p>
              <RankList rows={rows} />
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
