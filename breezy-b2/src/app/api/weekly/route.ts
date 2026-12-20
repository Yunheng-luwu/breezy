/**
 * AI 调养周报接口
 * GET  /api/weekly?week=YYYY-MM-DD  读某周报告 + 历史列表 + 当周/上周数据快照（用于对照）
 * POST /api/weekly                  生成/重新生成某周周报（同一周已生成且非 force 则直接返回）
 *
 * 复用 PR-A：buildAgentContext（用户真实数据快照）+ RAG 检索注入 + 参考来源下发 + 科普红线
 */
import { generateText } from "ai";
import { chatModel } from "@/lib/ai";
import { SYSTEM_PROMPT } from "@/lib/agent/prompt";
import { buildAgentContext } from "@/lib/agent/health-context";
import {
  searchByVector,
  searchByKeyword,
  formatRagContext,
  type RagHit,
} from "@/lib/rag";
import { getSessionUser } from "@/lib/auth";
import {
  getMondayOf,
  shiftDate,
  getWeeklyReport,
  listWeeklyReports,
  getWeeklyDataStats,
  upsertWeeklyReport,
} from "@/lib/queries";
import {
  buildWeeklySystemAddition,
  parseWeeklyOutput,
} from "@/lib/agent/weekly-prompt";

export const runtime = "nodejs";
export const maxDuration = 60;

function todayStr(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(
    d.getDate(),
  ).padStart(2, "0")}`;
}

function weekLabel(weekStart: string): string {
  const end = shiftDate(weekStart, 6);
  return `${weekStart.slice(5)} ~ ${end.slice(5)} 调养周报`;
}

export async function GET(req: Request) {
  const user = await getSessionUser(req);
  if (!user) return Response.json({ ok: false, error: "未登录" }, { status: 401 });

  const url = new URL(req.url);
  const target = url.searchParams.get("week") || todayStr();
  const weekStart = getMondayOf(target);
  const weekEnd = shiftDate(weekStart, 6);
  const prevStart = shiftDate(weekStart, -7);
  const prevEnd = shiftDate(prevStart, 6);

  const [report, history, stats, prevStats, prevReport] = await Promise.all([
    getWeeklyReport(user.id, weekStart),
    listWeeklyReports(user.id, 12),
    getWeeklyDataStats(user.id, weekStart, weekEnd),
    getWeeklyDataStats(user.id, prevStart, prevEnd),
    getWeeklyReport(user.id, prevStart),
  ]);

  return Response.json({
    ok: true,
    weekStart,
    weekEnd,
    todayMonday: getMondayOf(todayStr()),
    report,
    history,
    stats,
    prevStats,
    prevReport,
  });
}

export async function POST(req: Request) {
  const user = await getSessionUser(req);
  if (!user) return Response.json({ ok: false, error: "未登录" }, { status: 401 });

  let body: { week?: string; force?: boolean; queryVector?: number[] } = {};
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return Response.json({ ok: false, error: "请求格式错误" }, { status: 400 });
  }

  const target = body.week || todayStr();
  const weekStart = getMondayOf(target);
  const weekEnd = shiftDate(weekStart, 6);

  // 已有报告且非强制重生成 → 直接返回，避免重复消耗
  const existing = await getWeeklyReport(user.id, weekStart);
  if (existing && !body.force) {
    return Response.json({ ok: true, report: existing, reused: true });
  }

  const stats = await getWeeklyDataStats(user.id, weekStart, weekEnd);
  if (!stats.hasAny) {
    return Response.json(
      {
        ok: false,
        error: "本周还没有任何情绪、症状、跟练或作息记录，先去记录一下再来生成吧～",
      },
      { status: 400 },
    );
  }

  const prevStart = shiftDate(weekStart, -7);
  const [prevStats, prevReport, agentCtx] = await Promise.all([
    getWeeklyDataStats(user.id, prevStart, shiftDate(prevStart, 6)),
    getWeeklyReport(user.id, prevStart),
    buildAgentContext(user.id),
  ]);

  // RAG 检索：优先用前端浏览器端算出的 query 向量（真语义），缺失则降级关键词
  const ragQuery = `本周情绪主打${stats.moodTop || "无"}，症状${stats.symptomCount}条，跟练${stats.practiceCount}次，作息${stats.sleepDays}天，日常调养建议`;
  let ragHits: RagHit[] = body.queryVector?.length
    ? searchByVector(body.queryVector, 6)
    : searchByKeyword(ragQuery, 6);
  // 向量未就绪且数据型 query 关键词也未命中时，用通用调养词兜底，
  // 保证有参考资料注入 + 来源标签下发，不让 RAG 链路空转
  if (!ragHits.length) {
    ragHits = searchByKeyword("养生 调养 作息 功法 情绪 调理 穴位 食疗", 6);
  }
  const ragCtx = formatRagContext(ragHits);

  const weeklyAddition = buildWeeklySystemAddition(
    weekLabel(weekStart),
    stats,
    prevStats,
    prevReport,
  );
  const systemContent = [SYSTEM_PROMPT, weeklyAddition, agentCtx, ragCtx]
    .filter(Boolean)
    .join("\n\n");

  let text = "";
  try {
    const result = await generateText({
      model: chatModel,
      system: systemContent,
      prompt: `请生成${weekLabel(weekStart)}。`,
      temperature: 0.7,
    });
    text = result.text;
  } catch {
    return Response.json({ ok: false, error: "生成失败，请稍后重试" }, { status: 502 });
  }

  const parsed = parseWeeklyOutput(text);
  const dataSources = ragHits.slice(0, 6).map((h) => ({
    source: h.source,
    category: h.category,
    score: Math.round(h.score * 100),
  }));

  await upsertWeeklyReport(user.id, weekStart, {
    content: parsed.content,
    sources: dataSources,
    comparison: parsed.comparison,
    moodTop: stats.moodTop,
    moodDays: stats.moodDays,
    practiceCount: stats.practiceCount,
    symptomCount: stats.symptomCount,
    sleepDays: stats.sleepDays,
  });

  const report = await getWeeklyReport(user.id, weekStart);
  return Response.json({ ok: true, report });
}
