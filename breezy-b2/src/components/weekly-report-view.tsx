"use client";

/**
 * AI 调养周报：客户端视图
 * - 周切换 / 历史对照 / 实时数据跟踪卡 / 较上周变化对比 / 生成与重新生成
 * - 生成时浏览器端算 query 向量（复用 PR-A rag-client），失败后端降级关键词检索
 */
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { embedQuery, warmupModel } from "@/lib/rag-client";
import type {
  WeeklyReport,
  WeeklyDataStats,
  WeeklySource,
} from "@/lib/queries";

interface HistoryItem {
  weekStart: string;
  moodTop: string | null;
  moodDays: number;
  practiceCount: number;
  symptomCount: number;
  sleepDays: number;
  createdAt: string;
}

interface WeeklyPayload {
  weekStart: string;
  weekEnd: string;
  todayMonday: string;
  report: WeeklyReport | null;
  history: HistoryItem[];
  stats: WeeklyDataStats;
  prevStats: WeeklyDataStats;
  prevReport: WeeklyReport | null;
}

/** 把 [板块名](/路径) 渲染成可点击按钮（与对话页一致） */
function RichText({ text }: { text: string }) {
  const re = /\[([^\]\n]{1,24})\]\((\/[a-z][a-z0-9\-/?=&%#]*)\)/gi;
  const nodes: React.ReactNode[] = [];
  let last = 0;
  let m: RegExpExecArray | null;
  let key = 0;
  while ((m = re.exec(text))) {
    if (m.index > last) nodes.push(text.slice(last, m.index));
    nodes.push(
      <Link
        key={key++}
        href={m[2]}
        className="mx-0.5 inline-flex items-center rounded-md bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary transition-colors hover:bg-primary/20"
      >
        {m[1]} →
      </Link>,
    );
    last = re.lastIndex;
  }
  if (last < text.length) nodes.push(text.slice(last));
  return (
    <div className="whitespace-pre-wrap text-[15px] leading-7 text-ink/90">{nodes}</div>
  );
}

function RagSources({ sources }: { sources: WeeklySource[] }) {
  if (!sources.length) return null;
  return (
    <div className="mt-4 rounded-lg border border-dashed border-primary/25 bg-primary/[0.03] px-3 py-2">
      <p className="mb-1 text-[11px] font-medium text-primary/70">
        📚 参考来源（知识库语义检索）
      </p>
      <ul className="flex flex-wrap gap-1.5">
        {sources.map((s, i) => (
          <li
            key={i}
            className="inline-flex items-center gap-1 rounded-full bg-background/70 px-2 py-0.5 text-[10px] text-muted-foreground"
            title={`相关度 ${s.score}%`}
          >
            <span className="text-foreground/70">{s.source}</span>
            <span className="text-primary/60">{s.score}%</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** 单个对比指标：本周值 vs 上周值 + 箭头 */
function Metric({
  label,
  cur,
  prev,
  lowerIsBetter = false,
}: {
  label: string;
  cur: number;
  prev: number;
  lowerIsBetter?: boolean;
}) {
  const diff = cur - prev;
  let arrow = "—";
  let color = "text-muted-foreground";
  if (diff > 0) {
    arrow = "↑";
    color = lowerIsBetter ? "text-amber-600" : "text-emerald-600";
  } else if (diff < 0) {
    arrow = "↓";
    color = lowerIsBetter ? "text-emerald-600" : "text-amber-600";
  }
  return (
    <div className="rounded-lg bg-background/60 px-3 py-2">
      <p className="text-[11px] text-muted-foreground">{label}</p>
      <p className="mt-0.5 text-lg font-semibold text-ink">
        {cur}
        <span className="ml-1 text-xs font-normal text-muted-foreground">（上周 {prev}）</span>
      </p>
      <p className={`text-xs font-medium ${color}`}>
        {arrow} {diff > 0 ? `+${diff}` : diff}
      </p>
    </div>
  );
}

export function WeeklyReportView({ initial }: { initial: WeeklyPayload }) {
  const [weekStart, setWeekStart] = useState(initial.weekStart);
  const [data, setData] = useState<WeeklyPayload>(initial);
  const [loading, setLoading] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // 挂载时后台预热向量模型，生成时更快
  useEffect(() => {
    warmupModel();
  }, []);

  const fetchWeek = useCallback(async (ws: string) => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/weekly?week=${ws}`);
      const json = (await res.json()) as WeeklyPayload & { ok?: boolean; error?: string };
      if (json.ok === false) {
        setError(json.error ?? "加载失败");
      } else {
        setData(json as WeeklyPayload);
      }
    } catch {
      setError("网络异常，请稍后重试");
    } finally {
      setLoading(false);
    }
  }, []);

  const shiftWeek = (delta: number) => {
    const d = new Date(`${weekStart}T00:00:00`);
    d.setDate(d.getDate() + delta * 7);
    const ws = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(
      d.getDate(),
    ).padStart(2, "0")}`;
    setWeekStart(ws);
    void fetchWeek(ws);
  };

  const generate = async (force: boolean) => {
    setGenerating(true);
    setError(null);
    try {
      const q = `本周情绪主打${data.stats.moodTop || "无"}，症状${data.stats.symptomCount}条，跟练${data.stats.practiceCount}次，作息${data.stats.sleepDays}天，日常调养建议`;
      const queryVector = await embedQuery(q);
      const res = await fetch("/api/weekly", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ week: weekStart, force, queryVector }),
      });
      const json = (await res.json()) as { ok: boolean; error?: string };
      if (!json.ok) {
        setError(json.error ?? "生成失败，请稍后重试");
        return;
      }
      await fetchWeek(weekStart);
    } catch {
      setError("网络异常，请稍后重试");
    } finally {
      setGenerating(false);
    }
  };

  const isCurrentWeek = weekStart === data.todayMonday;
  const hasReport = !!data.report;
  const comparison = data.report?.comparison;
  const hasComparison =
    comparison && (comparison.improved.length > 0 || comparison.watchOut.length > 0);

  return (
    <div className="space-y-6">
      {/* 顶部：周切换 + 历史对照 */}
      <Card>
        <CardContent className="flex flex-wrap items-center justify-between gap-3 pt-6">
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" onClick={() => shiftWeek(-1)} disabled={loading}>
              ◀ 上周
            </Button>
            <div className="min-w-[150px] text-center">
              <p className="text-sm font-semibold text-ink">
                {data.weekStart} ~ {data.weekEnd}
              </p>
              <p className="text-[11px] text-muted-foreground">
                {isCurrentWeek ? "本周" : "历史周报"}
              </p>
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={() => shiftWeek(1)}
              disabled={loading || isCurrentWeek}
            >
              下周 ▶
            </Button>
            {!isCurrentWeek && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setWeekStart(data.todayMonday);
                  void fetchWeek(data.todayMonday);
                }}
              >
                回到本周
              </Button>
            )}
          </div>
          <div className="flex items-center gap-2">
            <label className="text-xs text-muted-foreground">对照往期：</label>
            <select
              className="rounded-lg border bg-card px-2 py-1 text-xs text-ink outline-none focus:border-primary"
              value=""
              onChange={(e) => {
                if (e.target.value) {
                  setWeekStart(e.target.value);
                  void fetchWeek(e.target.value);
                }
              }}
            >
              <option value="">选择周报…</option>
              {data.history
                .filter((h) => h.weekStart !== weekStart)
                .map((h) => (
                  <option key={h.weekStart} value={h.weekStart}>
                    {h.weekStart} 周报
                  </option>
                ))}
            </select>
          </div>
        </CardContent>
      </Card>

      {error && (
        <div className="rounded-lg border border-destructive/30 bg-destructive/5 px-4 py-2 text-sm text-destructive">
          {error}
        </div>
      )}

      {/* 实时数据跟踪卡 */}
      <Card>
        <CardContent className="pt-6">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-sm font-semibold text-ink">📊 本周记录跟踪</h3>
            <span className="text-[11px] text-muted-foreground">实时同步，随你的记录更新</span>
          </div>
          <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
            <div className="rounded-lg bg-primary/5 px-3 py-2">
              <p className="text-[11px] text-muted-foreground">情绪打卡</p>
              <p className="mt-0.5 text-lg font-semibold text-ink">{data.stats.moodDays} 天</p>
              <p className="text-[11px] text-muted-foreground">
                主打：{data.stats.moodTop || "—"}
              </p>
            </div>
            <div className="rounded-lg bg-primary/5 px-3 py-2">
              <p className="text-[11px] text-muted-foreground">八段锦跟练</p>
              <p className="mt-0.5 text-lg font-semibold text-ink">
                {data.stats.practiceCount} 次
              </p>
            </div>
            <div className="rounded-lg bg-primary/5 px-3 py-2">
              <p className="text-[11px] text-muted-foreground">症状记录</p>
              <p className="mt-0.5 text-lg font-semibold text-ink">
                {data.stats.symptomCount} 条
              </p>
            </div>
            <div className="rounded-lg bg-primary/5 px-3 py-2">
              <p className="text-[11px] text-muted-foreground">作息打卡</p>
              <p className="mt-0.5 text-lg font-semibold text-ink">{data.stats.sleepDays} 天</p>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* 较上周变化对比卡 */}
      {(hasComparison || data.prevStats.hasAny) && (
        <Card className="border-primary/20 bg-primary/[0.02]">
          <CardContent className="pt-6">
            <h3 className="mb-3 text-sm font-semibold text-ink">🔍 较上周变化</h3>

            {/* 确定性指标对比 */}
            <div className="mb-4 grid grid-cols-2 gap-2 md:grid-cols-4">
              <Metric
                label="情绪打卡天数"
                cur={data.stats.moodDays}
                prev={data.prevStats.moodDays}
              />
              <Metric
                label="八段锦跟练次数"
                cur={data.stats.practiceCount}
                prev={data.prevStats.practiceCount}
              />
              <Metric
                label="症状记录数"
                cur={data.stats.symptomCount}
                prev={data.prevStats.symptomCount}
                lowerIsBetter
              />
              <Metric
                label="作息打卡天数"
                cur={data.stats.sleepDays}
                prev={data.prevStats.sleepDays}
              />
            </div>

            {/* AI 语义对比 */}
            {hasComparison && (
              <div className="grid gap-3 md:grid-cols-2">
                {comparison!.improved.length > 0 && (
                  <div className="rounded-lg border border-emerald-200 bg-emerald-50/50 p-3">
                    <p className="mb-1.5 text-xs font-semibold text-emerald-700">✓ 改善了</p>
                    <ul className="space-y-1">
                      {comparison!.improved.map((t, i) => (
                        <li key={i} className="text-[13px] leading-6 text-emerald-900/80">
                          • {t}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                {comparison!.watchOut.length > 0 && (
                  <div className="rounded-lg border border-amber-200 bg-amber-50/50 p-3">
                    <p className="mb-1.5 text-xs font-semibold text-amber-700">⚠ 要注意</p>
                    <ul className="space-y-1">
                      {comparison!.watchOut.map((t, i) => (
                        <li key={i} className="text-[13px] leading-6 text-amber-900/80">
                          • {t}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}
            {!hasComparison && data.prevStats.hasAny && (
              <p className="text-[12px] text-muted-foreground">
                （这份周报生成时未产出对比分析，可点「重新生成」获取最新对比）
              </p>
            )}
          </CardContent>
        </Card>
      )}

      {/* 周报正文 / 生成入口 */}
      <Card>
        <CardContent className="pt-6">
          {hasReport ? (
            <>
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-base font-semibold text-ink">调养周报正文</h3>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => generate(true)}
                  disabled={generating}
                >
                  {generating ? "生成中…" : "🔄 重新生成最新版"}
                </Button>
              </div>
              <RichText text={data.report!.content} />
              <RagSources sources={data.report!.sources} />
              <p className="mt-3 text-[11px] text-muted-foreground">
                生成于 {String(data.report!.updatedAt ?? "").replace("T", " ").slice(0, 16) || "—"} ·
                以上建议不能替代医生面诊，症状持续或加重请及时就医
              </p>
            </>
          ) : (
            <div className="py-8 text-center">
              {data.stats.hasAny ? (
                <>
                  <p className="mb-1 text-sm font-medium text-ink">本周还没有生成调养周报</p>
                  <p className="mb-4 text-xs text-muted-foreground">
                    已有 {data.stats.moodDays + data.stats.practiceCount + data.stats.symptomCount + data.stats.sleepDays} 条记录，可以生成了
                  </p>
                  <Button onClick={() => generate(false)} disabled={generating || loading}>
                    {generating ? "生成中…" : "✨ 生成本周调养周报"}
                  </Button>
                  <p className="mt-3 text-[11px] text-muted-foreground">
                    首次需加载 AI 模型（约 30MB，缓存后很快），生成约需 10-20 秒
                  </p>
                </>
              ) : (
                <>
                  <p className="mb-1 text-sm font-medium text-ink">本周还没有任何记录</p>
                  <p className="mb-4 text-xs text-muted-foreground">
                    先去记录情绪、症状、跟练或作息，再来生成你的专属调养周报吧
                  </p>
                  <div className="flex flex-wrap justify-center gap-2">
                    <Link
                      href="/mood"
                      className="rounded-lg bg-primary px-4 py-2 text-sm text-primary-foreground hover:bg-primary/90"
                    >
                      去记录情绪
                    </Link>
                    <Link
                      href="/record"
                      className="rounded-lg border px-4 py-2 text-sm text-muted-foreground hover:border-primary hover:text-primary"
                    >
                      去健康记录
                    </Link>
                  </div>
                </>
              )}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
