import Link from "next/link";
import { headers, cookies } from "next/headers";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { HerbAtlas } from "@/components/herb-atlas";
import { HomeTodoPanel } from "@/components/home-todo-panel";
import { StatsPanel } from "@/components/stats-panel";
import { currentUserId, getDashboard, isLoggedIn } from "@/lib/queries";
import { dietData as dietLib } from "@/lib/data/diet";
import { foodLib } from "@/lib/data/food-lib";
import { herbs } from "@/lib/data/herbs";
import { acupoints } from "@/lib/data/acupoints";
import { getSolarTerm } from "@/lib/data/solar-term";
import { SEASON_DIET, seasonOf } from "@/lib/season";
import { CITY_COOKIE, getClothingSmart } from "@/lib/weather";

export const dynamic = "force-dynamic";

const WEEKDAYS = ["日", "一", "二", "三", "四", "五", "六"];

export default async function HomePage() {
  const userId = await currentUserId();
  const [dashboard, loggedIn] = await Promise.all([
    getDashboard(userId),
    isLoggedIn(),
  ]);

  const { user, todos, moods, favList } = dashboard;
  const now = new Date();
  const dateText = `${now.getFullYear()} 年 ${now.getMonth() + 1} 月 ${now.getDate()} 日 · 周${WEEKDAYS[now.getDay()]}`;

  // 天气（记住的城市 cookie > IP 定位，失败时静默不显示）
  const ip = (headers().get("x-forwarded-for") ?? "").split(",")[0].trim();
  const cookieCity = cookies().get(CITY_COOKIE)?.value?.trim() || undefined;
  const weather = await getClothingSmart(cookieCity, ip).catch(() => null);

  const soups = dietLib.soups ?? [];

  // 每日一穴：按当天在一年中的序号轮换
  const dayOfYear = Math.floor(
    (now.getTime() - new Date(now.getFullYear(), 0, 0).getTime()) / 86400000,
  );
  const dailyPoint = acupoints[dayOfYear % acupoints.length];

  const season = seasonOf(now);
  const term = getSolarTerm(now);

  return (
    <div className="space-y-8">
      {/* 顶部欢迎区 */}
      <section>
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="font-brush text-3xl font-bold text-ink">今日调养</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              {user?.name ?? "朋友"}，{dateText}
            </p>
            {weather && (
              <p className="mt-1 text-sm text-muted-foreground">
                {weather.weather} {weather.temp}°C · 📍 {weather.city || "本地"}
              </p>
            )}
            <p className="mt-1 text-xs text-muted-foreground">
              🌿 {term} · {season}季 ｜ {SEASON_DIET[season]}
            </p>
          </div>
          <div className="flex items-center gap-4">
            <Link
              href={`/assistant?q=${encodeURIComponent("请根据我的健康档案和今日状态，定制一套调理方案（作息 / 饮食 / 穴位）")}`}
              className="rounded-md bg-primary px-4 py-2 text-sm text-primary-foreground transition-colors hover:bg-primary/90"
            >
              AI养生定制
            </Link>
            <div className="text-right">
              <p className="text-xs text-muted-foreground">情绪自评</p>
              <p className="font-brush text-2xl font-bold text-primary">
                {user?.score ?? "--"}
                <span className="ml-2 text-sm font-normal text-muted-foreground">
                  {user?.level ?? ""}
                </span>
              </p>
            </div>
          </div>
        </div>

        {!loggedIn && (
          <div className="mt-4 flex flex-wrap items-center gap-2 rounded-lg border border-dashed border-primary/30 bg-primary/5 px-4 py-2 text-xs text-muted-foreground">
            未登录：个人数据为空，登录后可查看并保存属于你的记录
            <Link href="/login" className="text-primary hover:underline">
              去登录 →
            </Link>
          </div>
        )}
      </section>

      {/* 中药图鉴 · 今日精选 */}
      <section>
        <HerbAtlas herbs={herbs} foodLib={foodLib} soups={soups} />
      </section>

      {/* 每日一穴 */}
      {dailyPoint && (
        <section>
          <div className="mb-4 flex items-center justify-between">
            <h2 className="font-brush text-2xl font-bold text-ink">每日一穴</h2>
            <span className="text-xs text-muted-foreground">按日轮换 · 随手按一按</span>
          </div>
          <Card className="relative border-primary/20 bg-card/80">
            <Link
              href={`/care?acupoint=${encodeURIComponent(dailyPoint.name)}`}
              className="absolute right-4 top-4 text-sm text-primary hover:underline"
            >
              查看详情 →
            </Link>
            <CardHeader className="pb-2">
              <div className="flex items-center gap-3">
                <span className="text-3xl">{dailyPoint.icon ?? "📍"}</span>
                <div>
                  <CardTitle className="text-base text-ink">{dailyPoint.name}</CardTitle>
                  <p className="text-xs text-muted-foreground">
                    {dailyPoint.meridian ?? dailyPoint.tag ?? "日常按揉"}
                  </p>
                </div>
              </div>
            </CardHeader>
            <CardContent className="space-y-2 text-sm leading-relaxed">
              <p className="text-muted-foreground">
                <span className="font-medium text-ink">定位：</span>
                {dailyPoint.location_easy}
              </p>
              {dailyPoint.method && (
                <p className="text-muted-foreground">
                  <span className="font-medium text-ink">手法：</span>
                  {dailyPoint.method}
                  {dailyPoint.duration ? `（${dailyPoint.duration}）` : ""}
                </p>
              )}
              <p className="text-jade">
                <span className="font-medium text-ink">功效：</span>
                {dailyPoint.effect}
              </p>
            </CardContent>
          </Card>
        </section>
      )}

      {/* 今日节律 */}
      <section>
        <div className="mb-4 flex items-center justify-between">
          <h2 className="font-brush text-2xl font-bold text-ink">今日调理待办</h2>
          <Link href="/rhythm" className="text-sm text-primary hover:underline">
            详情 →
          </Link>
        </div>
        <Card>
          <CardContent className="px-6 pb-6 pt-0">
            <HomeTodoPanel todos={todos} />
          </CardContent>
        </Card>
      </section>

      {/* 我的状态（只读，管理在个人中心） */}
      <StatsPanel
        mode="preview"
        score={user?.score ?? null}
        level={user?.level ?? null}
        todos={todos}
        favList={favList}
        moods={moods}
      />
    </div>
  );
}
