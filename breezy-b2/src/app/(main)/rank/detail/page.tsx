import Link from "next/link";
import { Card, CardContent } from "@/components/ui/card";
import { query } from "@/lib/db";
import { PageHero } from "@/components/page-hero";

export const dynamic = "force-dynamic";

interface StatRow {
  best: number | null;
  total: number;
  maxReps: number | null;
}
interface HistoryRow {
  score: number;
  reps: number;
  date: string;
}
interface UserRow {
  name: string | null;
}

/** 排行榜详情：某用户某动作的全部练习记录（最高分 / 回数 / 每次遍数） */
export default async function RankDetailPage({
  searchParams,
}: {
  searchParams?: { uid?: string; action?: string };
}) {
  const uid = Number(searchParams?.uid);
  const action = searchParams?.action ?? "";
  const validUid = Number.isInteger(uid) && uid > 0;

  const [userRows, statRows, history] = validUid
    ? await Promise.all([
        query<UserRow>("SELECT name FROM users WHERE id = ?", [uid]),
        query<StatRow>(
          "SELECT MAX(score) AS best, COUNT(*) AS total, MAX(reps) AS maxReps FROM practice_scores WHERE user_id = ? AND action = ?",
          [uid, action],
        ),
        query<HistoryRow>(
          "SELECT score, reps, DATE_FORMAT(created_at, '%Y-%m-%d %H:%i') AS date FROM practice_scores WHERE user_id = ? AND action = ? ORDER BY created_at DESC LIMIT 100",
          [uid, action],
        ),
      ])
    : ([ [], [], [] ] as const);

  const userName = userRows[0]?.name ?? "松友";
  const stat = statRows[0];
  const best = Number(stat?.best ?? 0);
  const total = Number(stat?.total ?? 0);
  const maxReps = Number(stat?.maxReps ?? 0);
  const hasData = validUid && total > 0;

  const stats = [
    { label: "最高分", value: String(best), accent: true },
    { label: "练习回数", value: String(total), accent: false },
    { label: "一次最多遍数", value: String(maxReps), accent: false },
  ];

  return (
    <div className="space-y-6">
      <Link
        href="/rank"
        className="inline-flex items-center gap-1 text-sm text-muted-foreground transition-colors hover:text-ink"
      >
        ← 返回排行榜
      </Link>

      <PageHero
        img="/img/banners/rank.jpg"
        title={`${userName} · ${action}`}
        subtitle="AI 跟练成绩详情"
      />

      {hasData ? (
        <>
          <div className="grid gap-4 sm:grid-cols-3">
            {stats.map((s) => (
              <Card key={s.label}>
                <CardContent className="pt-6 text-center">
                  <p className="text-xs text-muted-foreground">{s.label}</p>
                  <p
                    className={
                      "mt-1 text-3xl font-bold " + (s.accent ? "text-jade" : "text-ink")
                    }
                  >
                    {s.value}
                  </p>
                </CardContent>
              </Card>
            ))}
          </div>

          <Card>
            <CardContent className="pt-6">
              <h3 className="mb-3 font-semibold text-ink">每次练习记录</h3>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b text-left text-xs text-muted-foreground">
                      <th className="py-2 pr-4 font-medium">日期</th>
                      <th className="py-2 pr-4 font-medium">得分</th>
                      <th className="py-2 font-medium">做了几遍</th>
                    </tr>
                  </thead>
                  <tbody>
                    {history.map((r, i) => (
                      <tr key={i} className="border-b last:border-0">
                        <td className="py-3 pr-4 text-muted-foreground">{r.date}</td>
                        <td className="py-3 pr-4 font-bold text-jade">{r.score}</td>
                        <td className="py-3 text-ink">{r.reps} 遍</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>
        </>
      ) : (
        <Card>
          <CardContent className="pt-6 text-center text-sm text-muted-foreground">
            暂无练习记录
          </CardContent>
        </Card>
      )}
    </div>
  );
}
