/**
 * AI 调养周报：专属系统指令 + 输出解析
 * 与 SYSTEM_PROMPT 拼接使用，复用科普不越界诊断的红线
 */
import type { WeeklyDataStats, WeeklyReport } from "@/lib/queries";

/** 周报对比 JSON 的分隔标记（AI 在正文末尾输出，后端据此拆分） */
export const COMPARISON_MARKER = "===WEEKLY_COMPARISON===";

export interface ParsedWeekly {
  content: string;
  comparison: { improved: string[]; watchOut: string[] };
}

function fmtStats(s: WeeklyDataStats): string {
  return [
    `情绪打卡 ${s.moodDays} 天${s.moodTop ? `，主打情绪「${s.moodTop}」` : ""}`,
    `八段锦跟练 ${s.practiceCount} 次`,
    `症状记录 ${s.symptomCount} 条`,
    `作息打卡 ${s.sleepDays} 天`,
  ].join("；");
}

/** 拼接到 SYSTEM_PROMPT 之后的周报专属指令 */
export function buildWeeklySystemAddition(
  weekLabel: string,
  stats: WeeklyDataStats,
  prevStats: WeeklyDataStats | null,
  prevReport: WeeklyReport | null,
): string {
  const blocks: string[] = [];

  blocks.push(
    `【本次任务：生成「${weekLabel}」调养周报】
你要根据用户的真实记录，生成一份温柔、有洞察的调养周报。周报分三节，用纯文本输出，每节用「一、二、三」加标题：
一、本周概览：用 2-3 句话概括用户本周的状态（情绪、跟练、作息、症状），落到具体数字，不空洞。
二、洞察分析：找出本周记录里值得关注的 1-2 个关联（如情绪与症状、作息与精神状态、跟练坚持度），结合知识库资料给出中医养生角度的通俗解读。引用到资料知识时，在相关句子后标注〔来源：知识库·XX〕。
三、下周调养建议：给 3-4 条具体可执行的建议（穴位/食疗/作息/功法），包含部位、时长、频率，克制表述（有助于/可以尝试）。涉及资料知识同样标注〔来源：知识库·XX〕。结尾用一句话提醒：以上建议不能替代医生面诊，症状持续或加重请及时就医。`,
  );

  blocks.push(`【本周真实数据快照（这是生成周报的事实依据，缺失的项就是没有，禁止编造）】
- ${fmtStats(stats)}`);

  if (prevStats) {
    blocks.push(
      `【上周数据快照（用于对比）】
- ${fmtStats(prevStats)}` +
        (prevReport
          ? `\n【上周周报正文（请据此指出本周相比上周改善了什么、需要注意什么）】\n${prevReport.content.slice(0, 600)}`
          : ""),
    );
  }

  blocks.push(
    `【输出格式（严格遵守）】
1. 正文只输出三节纯文本，不要输出 Markdown 代码块，不要额外寒暄或解释。
2. 正文结束后，另起一行输出标记 ${COMPARISON_MARKER}，下一行输出一个 JSON 对象，格式严格为 {"improved":["..."],"watchOut":["..."]}：
   - improved：本周相比上周改善了什么（2-3 条，只基于真实数据，如「情绪打卡从 2 天增加到 5 天」「症状记录减少」）；没有上周数据时填 []
   - watchOut：本周需要注意什么（2-3 条，只基于真实数据与洞察，如「入睡时间偏晚」「新增肩颈僵硬记录」）；没有则填 []
   - 两项都只基于真实数据，禁止编造；没有可对比的上周数据时 improved 和 watchOut 都为 []`,
  );

  return blocks.join("\n\n");
}

/** 从 AI 输出里拆出正文与对比 JSON；解析失败时正文保留、对比置空 */
export function parseWeeklyOutput(text: string): ParsedWeekly {
  const idx = text.indexOf(COMPARISON_MARKER);
  let content = text.trim();
  const comparison = { improved: [] as string[], watchOut: [] as string[] };
  if (idx >= 0) {
    content = text.slice(0, idx).trim();
    const raw = text.slice(idx + COMPARISON_MARKER.length).trim();
    const cleaned = raw.replace(/^```(?:json)?/i, "").replace(/```$/, "").trim();
    try {
      const obj = JSON.parse(cleaned);
      if (Array.isArray(obj.improved))
        comparison.improved = obj.improved.filter((x: unknown) => typeof x === "string");
      if (Array.isArray(obj.watchOut))
        comparison.watchOut = obj.watchOut.filter((x: unknown) => typeof x === "string");
    } catch {
      // 解析失败不影响正文展示
    }
  }
  return { content, comparison };
}
