/**
 * MCP 工具业务适配层：薄封装现有查询，强制以签名身份（userId）为唯一数据边界。
 * 所有函数都只接收 userId，不接受客户端传入的 userId，杜绝越权。
 * 不做医疗诊断：仅返回结构化健康记录/知识/天气 + 写草稿动作。
 */
import { query } from "@/lib/db";
import { getHealthProfile, getChronicProfile, getMedicines } from "@/lib/queries";
import { searchByKeyword } from "@/lib/rag";
import { getClothingSmart, getClientIp } from "@/lib/weather";
import { getSolarTerm } from "@/lib/data/solar-term";

export const WEATHER_UNAVAILABLE = { available: false } as const;

/** 允许写入草稿的动作白名单（与站内 Agent 的 propose_* 工具一致） */
const ALLOWED_ACTIONS = ["add_plan", "add_reminder"] as const;

/** 计算入睡→起床的分钟数，跨天（起床时刻小于入睡时刻）加 24h */
function minutesBetween(sleep: string, wake: string): number | null {
  if (!sleep || !sleep.includes(":") || !wake || !wake.includes(":")) return null;
  const [sh, sm] = sleep.split(":").map(Number);
  const [wh, wm] = wake.split(":").map(Number);
  if ([sh, sm, wh, wm].some((n) => Number.isNaN(n))) return null;
  let mins = wh * 60 + wm - (sh * 60 + sm);
  if (mins < 0) mins += 24 * 60;
  return mins;
}

export async function getProfile(userId: number) {
  const [hp, cp, meds] = await Promise.all([
    getHealthProfile(userId),
    getChronicProfile(userId),
    getMedicines(userId),
  ]);
  return {
    constitution: hp.constitution || "未填写",
    age: "未填写",
    city: "未设置",
    allergy: hp.allergy
      ? hp.allergy.split(/[,，、]/).map((s) => s.trim()).filter(Boolean)
      : [],
    chronic: cp
      ? {
          hasCondition: cp.hasDisease,
          conditions: cp.diseases
            ? cp.diseases.split(/[、,，]/).map((s) => s.trim()).filter(Boolean)
            : [],
          pregnancy: cp.pregnancy,
        }
      : { hasCondition: false, conditions: [], pregnancy: "none" },
    medicines: meds.map((m) => ({
      name: m.name,
      dose: m.dose,
      frequency: m.time || "",
    })),
  };
}

export async function getRecentRecords(userId: number, days = 3) {
  const since = new Date(Date.now() - days * 86400000);
  const [sleepRows, moodRows, symptomRows, practiceRow] = await Promise.all([
    query<{ checkin_date: string; sleep_time: string; wake_time: string }>(
      `SELECT checkin_date, sleep_time, wake_time
         FROM sleep_checkins
        WHERE user_id = ? AND checkin_date >= DATE_SUB(CURDATE(), INTERVAL ? DAY)`,
      [userId, days],
    ),
    query<{ mood: string; cnt: number | string }>(
      `SELECT mood, COUNT(*) AS cnt FROM mood_checkins
        WHERE user_id = ? AND created_at >= ? GROUP BY mood`,
      [userId, since],
    ),
    query<{ symptom: string; cnt: number | string }>(
      `SELECT symptom, COUNT(*) AS cnt FROM symptoms
        WHERE user_id = ? AND created_at >= ?
        GROUP BY symptom ORDER BY cnt DESC LIMIT 3`,
      [userId, since],
    ),
    query<{ cnt: number | string }>(
      `SELECT COUNT(*) AS cnt FROM practice_scores WHERE user_id = ? AND created_at >= ?`,
      [userId, since],
    ),
  ]);
  const sleepMins = sleepRows
    .map((r) => minutesBetween(r.sleep_time, r.wake_time))
    .filter((n): n is number => n !== null);
  const sleepAvg = sleepMins.length
    ? Math.round(sleepMins.reduce((a, b) => a + b, 0) / sleepMins.length)
    : 0;
  return {
    sleepAvgMinutes: sleepAvg,
    moodCounts: moodRows.map((r) => ({ mood: r.mood, count: Number(r.cnt) })),
    topSymptoms: symptomRows.map((r) => r.symptom),
    practiceCount: Number(practiceRow[0]?.cnt ?? 0),
  };
}

export async function searchKnowledge(
  userId: number,
  input: { query: string; topK?: number; constitution?: string },
) {
  const topK = Math.min(8, Math.max(1, input.topK ?? 3));
  // 服务端无前端向量，走关键词降级分支——与站内 RAG 同一入口（searchByKeyword），不写第二套检索
  const hits = await searchByKeyword(input.query, topK);
  const snippets = hits.slice(0, topK).map((h) => ({
    title: String(h.source ?? ""),
    snippet: String(h.text ?? "").slice(0, 140),
  }));
  return { query: input.query, count: snippets.length, snippets };
}

export async function getWeather(userId: number, city?: string, ip?: string) {
  try {
    const data = await getClothingSmart(city || "", ip || "");
    if (!data) return WEATHER_UNAVAILABLE;
    let solarTerm: string | undefined;
    try {
      solarTerm = getSolarTerm(new Date()) as unknown as string;
    } catch {
      solarTerm = undefined;
    }
    return {
      available: true,
      city: data.city,
      tempC: data.temp,
      text: data.weatherText,
      solarTerm,
    };
  } catch {
    return WEATHER_UNAVAILABLE;
  }
}

export async function proposeActions(
  userId: number,
  input: { action: string; payload: Record<string, unknown> },
) {
  if (!ALLOWED_ACTIONS.includes(input.action as (typeof ALLOWED_ACTIONS)[number])) {
    return { ok: false, message: `不支持的动作：${input.action}` };
  }
  const id = crypto.randomUUID();
  const expiresAt = new Date(Date.now() + 60 * 60 * 1000);
  await query(
    `INSERT INTO pending_actions (id, user_id, action, payload, status, expires_at)
     VALUES (?, ?, ?, ?, 'pending', ?)`,
    [id, userId, input.action, JSON.stringify(input.payload), expiresAt],
  );
  return { ok: true, actionId: id, action: input.action, expiresAt: expiresAt.toISOString() };
}

export { getClientIp };
