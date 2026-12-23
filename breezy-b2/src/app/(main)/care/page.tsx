import Link from "next/link";
import { AcupointGrid } from "@/components/acupoint-grid";
import { CareTabs } from "@/components/care-tabs";
import { FootbathSection, type Footbath } from "@/components/footbath-section";
import { PageHero } from "@/components/page-hero";
import { bannerSets } from "@/lib/data/banners";
import { acupoints } from "@/lib/data/acupoints";
import { dietData } from "@/lib/data/diet";
import { currentUserId, getFavorites } from "@/lib/queries";

export const dynamic = "force-dynamic";

const footbaths = (dietData.footbaths ?? []) as Footbath[];

export default async function CarePage({
  searchParams,
}: {
  searchParams?: { acupoint?: string };
}) {
  const userId = await currentUserId();
  // 未登录无收藏，短路避免无谓 DB 查询（本地无 DB 时也可正常预览）
  const favorites = userId > 0 ? await getFavorites(userId) : [];
  const acuFavs = favorites
    .filter((f) => f.favType === "acupoint")
    .map((f) => f.targetName);
  const bathFavs = favorites
    .filter((f) => f.favType === "footbath")
    .map((f) => f.targetName);

  // 每日一穴：从原首页「今日调养」迁过来，按当天在一年中的序号轮换
  const now = new Date();
  const dayOfYear = Math.floor(
    (now.getTime() - new Date(now.getFullYear(), 0, 0).getTime()) / 86400000,
  );
  const dailyPoint = acupoints[dayOfYear % acupoints.length];

  return (
    <div className="space-y-10">
      <PageHero
        imgs={bannerSets.care}
        title="居家保健"
        subtitle="泡脚助眠 · 穴位疏通 · 草本调理"
      />

      {/* 每日一穴 */}
      {dailyPoint && (
        <Link
          href={`/care?acupoint=${encodeURIComponent(dailyPoint.name)}`}
          className="flex items-center gap-4 rounded-xl border border-primary/20 bg-card/80 p-4 transition-colors hover:border-primary"
        >
          <span className="text-3xl">{dailyPoint.icon ?? "📍"}</span>
          <div className="min-w-0 flex-1">
            <p className="text-xs text-muted-foreground">每日一穴 · 按日轮换</p>
            <p className="text-base font-semibold text-ink">
              {dailyPoint.name}
              <span className="ml-2 text-xs font-normal text-muted-foreground">
                {dailyPoint.meridian ?? dailyPoint.tag ?? "日常按揉"}
              </span>
            </p>
            <p className="mt-1 truncate text-xs text-muted-foreground">
              定位：{dailyPoint.location_easy}
            </p>
          </div>
          <span className="shrink-0 text-sm text-primary">查看详情 →</span>
        </Link>
      )}

      {/* 穴位疏通 / 泡脚助眠（页签切换，对齐冻结版布局） */}
      <CareTabs
        initialTab={searchParams?.acupoint ? "acupoint" : undefined}
        acupoint={
          <AcupointGrid
            acupoints={acupoints}
            favorites={acuFavs}
            initialAcupoint={searchParams?.acupoint}
          />
        }
        footbath={<FootbathSection footbaths={footbaths} favorites={bathFavs} />}
      />
    </div>
  );
}
