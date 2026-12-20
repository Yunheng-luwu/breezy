import Link from "next/link";
import { Card, CardContent } from "@/components/ui/card";
import { PageHero } from "@/components/page-hero";
import { bannerSets } from "@/lib/data/banners";
import { WeeklyReportView } from "@/components/weekly-report-view";
import {
  currentUserId,
  isLoggedIn,
  getMondayOf,
  shiftDate,
  getWeeklyReport,
  listWeeklyReports,
  getWeeklyDataStats,
} from "@/lib/queries";

function todayStr(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(
    d.getDate(),
  ).padStart(2, "0")}`;
}

export default async function WeeklyPage({
  searchParams,
}: {
  searchParams?: { week?: string };
}) {
  const uid = await currentUserId();
  const loggedIn = await isLoggedIn();

  if (!loggedIn || !uid) {
    return (
      <div className="space-y-8">
        <PageHero
          imgs={bannerSets.home}
          title="调养周报"
          subtitle="AI 总结你一周的调养状态"
        />
        <Card className="border-primary/30 bg-primary/5">
          <CardContent className="flex flex-wrap items-center justify-between gap-3 p-4">
            <p className="text-sm text-muted-foreground">
              登录后可查看并生成属于你的调养周报。
            </p>
            <Link
              href="/login"
              className="rounded-lg bg-primary px-4 py-2 text-sm text-primary-foreground transition-colors hover:bg-primary/90"
            >
              去登录
            </Link>
          </CardContent>
        </Card>
      </div>
    );
  }

  const target = searchParams?.week || todayStr();
  const weekStart = getMondayOf(target);
  const weekEnd = shiftDate(weekStart, 6);
  const prevStart = shiftDate(weekStart, -7);

  const [report, history, stats, prevStats, prevReport] = await Promise.all([
    getWeeklyReport(uid, weekStart),
    listWeeklyReports(uid, 12),
    getWeeklyDataStats(uid, weekStart, weekEnd),
    getWeeklyDataStats(uid, prevStart, shiftDate(prevStart, 6)),
    getWeeklyReport(uid, prevStart),
  ]);

  return (
    <div className="space-y-8">
      <PageHero
        imgs={bannerSets.home}
        title="调养周报"
        subtitle="AI 总结你一周的调养状态 · 对比上周的变化"
      />
      <WeeklyReportView
        initial={{
          weekStart,
          weekEnd,
          todayMonday: getMondayOf(todayStr()),
          report,
          history,
          stats,
          prevStats,
          prevReport,
        }}
      />
    </div>
  );
}
