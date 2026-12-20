import Link from "next/link";
import { Card, CardContent } from "@/components/ui/card";
import {
  currentUserId,
  getMondayOf,
  shiftDate,
  getWeeklyReport,
  getWeeklyDataStats,
} from "@/lib/queries";

function todayStr(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(
    d.getDate(),
  ).padStart(2, "0")}`;
}

export async function WeeklyEntryCard() {
  const uid = await currentUserId();
  if (!uid) return null;

  const weekStart = getMondayOf(todayStr());
  const weekEnd = shiftDate(weekStart, 6);
  const [report, stats] = await Promise.all([
    getWeeklyReport(uid, weekStart),
    getWeeklyDataStats(uid, weekStart, weekEnd),
  ]);

  return (
    <Card className="border-primary/25 bg-gradient-to-br from-primary/[0.06] to-transparent">
      <CardContent className="flex flex-wrap items-center justify-between gap-4 pt-6">
        <div className="min-w-0 flex-1">
          <div className="mb-1 flex items-center gap-2">
            <span className="text-base">📋</span>
            <h2 className="text-base font-semibold text-ink">调养周报</h2>
            <span className="text-[11px] text-muted-foreground">
              {weekStart.slice(5)} ~ {weekEnd.slice(5)} · 本周
            </span>
          </div>
          {report ? (
            <>
              <p className="line-clamp-2 max-w-xl text-[13px] leading-6 text-muted-foreground">
                {report.content.slice(0, 90)}…
              </p>
              <p className="mt-1 text-[11px] text-muted-foreground">
                主打情绪：{stats.moodTop || "—"} · 跟练 {stats.practiceCount} 次 · 症状{" "}
                {stats.symptomCount} 条
              </p>
            </>
          ) : stats.hasAny ? (
            <p className="text-[13px] text-muted-foreground">
              本周已有 {stats.moodDays + stats.practiceCount + stats.symptomCount + stats.sleepDays}{" "}
              条记录，生成一份专属调养周报吧～
            </p>
          ) : (
            <p className="text-[13px] text-muted-foreground">
              记录情绪、症状、跟练或作息后，AI 会为你生成一周调养总结。
            </p>
          )}
        </div>
        <Link
          href="/profile/weekly"
          className="shrink-0 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
        >
          {report ? "查看完整报告 →" : stats.hasAny ? "生成周报 →" : "去看看 →"}
        </Link>
      </CardContent>
    </Card>
  );
}
