/**
 * 功法 AI 教练纠错接口
 * 整套八段锦结束后，对得分偏低的式子，结合该式「常见错误」与用户体质档案，
 * 调用大模型生成只纠姿势的个性化纠正建议。
 * 红线：只纠正动作姿势，不做医疗诊断；生成后经 detectSafety 兜底校验。
 */
import { generateText } from "ai";
import { chatModel } from "@/lib/ai";
import { getSessionUser } from "@/lib/auth";
import { getPracticeDetail } from "@/lib/knowledge";
import { buildAgentContext } from "@/lib/agent/health-context";
import { detectSafety } from "@/lib/agent/safety";

export const runtime = "nodejs";

interface ActionScore {
  name: string;
  score: number;
  reps: number;
}

const WEAK_THRESHOLD = 75; // 低于该分视为需要纠错

export async function POST(req: Request) {
  const user = await getSessionUser(req);
  if (!user) return Response.json({ error: "未登录" }, { status: 401 });

  let body: { actionScores?: ActionScore[] };
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: "参数错误" }, { status: 400 });
  }

  const actionScores = body.actionScores ?? [];
  // 只对有有效成绩且得分偏低的式子生成纠错
  const weak = actionScores.filter((a) => a.score > 0 && a.reps > 0 && a.score < WEAK_THRESHOLD);

  if (weak.length === 0) {
    return Response.json({ advice: null, allGood: true });
  }

  // 查每个弱式的常见错误 / 功效
  const details = weak.map((a) => {
    const d = getPracticeDetail(a.name);
    return {
      name: a.name,
      score: a.score,
      mistakes: (d?.mistakes as string) || "（暂无记录）",
    };
  });

  // 用户健康背景（含体质档案）→ 个性化依据；失败则降级为通用建议
  let healthCtx = "";
  try {
    healthCtx = await buildAgentContext(user.id);
  } catch {
    healthCtx = "";
  }

  const system = [
    "你是八段锦 AI 跟练教练。根据用户跟练得分和该式常见错误，给出针对性纠正建议。",
    "【硬性红线】",
    "1. 只纠正动作姿势（关节角度、发力部位、呼吸节奏），绝不做医疗诊断、不开药、不判断疾病；",
    "2. 可结合用户体质给出运动强度/节奏建议，但不下体质诊断结论；",
    "3. 语气鼓励、具体，每条建议不超过 50 字，用「1. 2. 3.」编号；",
    "4. 得分越低的式子，改进方向越要明确。",
    `用户健康背景：${healthCtx || "（暂无档案，给出通用建议）"}`,
  ].join("\n");

  const prompt = [
    "用户八段锦跟练得分偏低的式子：",
    ...details.map((d) => `· ${d.name}：${d.score}分｜常见错误：${d.mistakes}`),
    "请针对这些式子分别给出 1 句纠正建议，只纠姿势。",
  ].join("\n");

  const { text } = await generateText({ model: chatModel, system, prompt });

  // 安全兜底：若生成内容触发红线（含诊断/用药/急症），回退到安全通用文案
  const safe = detectSafety(text);
  if (safe.level !== "normal") {
    return Response.json({
      advice:
        "动作不标准时建议放慢节奏、对照示范视频逐式练习，重点关注关节角度与呼吸配合；如练习中出现不适请停止并咨询专业教练。",
      allGood: false,
    });
  }

  return Response.json({ advice: text, allGood: false });
}
