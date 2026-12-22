/**
 * MCP 服务端端点：/api/mcp
 * 用 mcp-handler@2 托管 5 个工具（get_profile / get_recent_records /
 * search_knowledge / get_weather / propose_actions），JWT 鉴权。
 * 身份只来自签名令牌，工具 schema 中没有 userId——越权数据拿不到。
 * 阶段一只暴露端点给外部 MCP 客户端（Inspector/Claude 等），不改造站内 Agent。
 */
import { createMcpHandler, withMcpAuth } from "mcp-handler";
import type { AuthInfo } from "@modelcontextprotocol/server";
import { z } from "zod";
import { verifyMcpToken } from "@/lib/mcp/token";
import {
  getProfile,
  getRecentRecords,
  searchKnowledge,
  getWeather,
  proposeActions,
  getClientIp,
} from "@/lib/mcp/service";

const ok = (data: unknown) => ({
  content: [{ type: "text" as const, text: JSON.stringify(data) }],
});
const fail = (message: string) => ({
  content: [{ type: "text" as const, text: JSON.stringify({ error: message }) }],
  isError: true,
});

/** 从 Authorization bearer 或 x-mcp-token 取令牌并验签，返回 AuthInfo */
async function verifyToken(
  req: Request,
  bearerToken?: string,
): Promise<AuthInfo | undefined> {
  const token = bearerToken ?? req.headers.get("x-mcp-token") ?? "";
  if (!token) return undefined;
  try {
    const p = await verifyMcpToken(token);
    return {
      token,
      clientId: "songxu-mcp",
      principal: p.userId,
      scopes: p.scopes,
    } as unknown as AuthInfo;
  } catch {
    return undefined;
  }
}

function currentUserId(ctx: { http?: { authInfo?: unknown } }): number {
  const auth = ctx.http?.authInfo as { principal?: string } | undefined;
  return Number(auth?.principal) || 0;
}

const handler = createMcpHandler(
  (server) => {
    server.registerTool(
      "get_profile",
      {
        title: "获取用户健康档案",
        description:
          "返回当前用户的体质、年龄段、城市、过敏原、慢病史、用药清单。仅用于科普建议，不作诊断。",
        inputSchema: z.object({}),
      },
      async (_input, ctx) => {
        const userId = currentUserId(ctx);
        if (!userId) return fail("未授权");
        return ok(await getProfile(userId));
      },
    );

    server.registerTool(
      "get_recent_records",
      {
        title: "获取近期健康记录",
        description: "返回近 N 天（默认 3 天）的睡眠均长、情绪计数、常见症状、跟练次数。",
        inputSchema: z.object({
          days: z.number().int().min(1).max(30).optional(),
        }),
      },
      async (input, ctx) => {
        const userId = currentUserId(ctx);
        if (!userId) return fail("未授权");
        return ok(await getRecentRecords(userId, input.days ?? 3));
      },
    );

    server.registerTool(
      "search_knowledge",
      {
        title: "搜索中医养生知识库",
        description:
          "在穴位/功法/药膳/泡脚方知识库中检索，返回最相关的 topK 条摘要。未覆盖时 count 为 0，不要编造。",
        inputSchema: z.object({
          query: z.string().min(1),
          topK: z.number().int().min(1).max(8).optional(),
          constitution: z.string().optional(),
        }),
      },
      async (input, ctx) => {
        const userId = currentUserId(ctx);
        if (!userId) return fail("未授权");
        return ok(await searchKnowledge(userId, input));
      },
    );

    server.registerTool(
      "get_weather",
      {
        title: "获取实时天气",
        description: "返回指定城市（默认定位城市）的温度、天气、节气。失败时 available 为 false，不要编造天气。",
        inputSchema: z.object({
          city: z.string().optional(),
        }),
      },
      async (input, ctx) => {
        const userId = currentUserId(ctx);
        if (!userId) return fail("未授权");
        const req = ctx.http?.req;
        const ip = req ? getClientIp(req) : "";
        return ok(await getWeather(userId, input.city, ip));
      },
    );

    server.registerTool(
      "propose_actions",
      {
        title: "提议待办或提醒（写草稿，需用户确认）",
        description:
          "把待办/提醒写入 pending_actions 草稿表，不直接落库正式任务。需用户在前端确认后才生效。需要 mcp:propose 权限。",
        inputSchema: z.object({
          action: z.string(),
          payload: z.record(z.string(), z.unknown()),
        }),
      },
      async (input, ctx) => {
        const userId = currentUserId(ctx);
        if (!userId) return fail("未授权");
        const auth = ctx.http?.authInfo as { scopes?: string[] } | undefined;
        const scopes = auth?.scopes ?? [];
        if (!scopes.includes("mcp:propose")) return fail("需要 mcp:propose 权限");
        return ok(await proposeActions(userId, input));
      },
    );
  },
  {
    serverInfo: { name: "songxu-breezy-mcp", version: "1.0.0" },
    instructions:
      "松序 Breezy 中医养生科普工具集。所有返回仅用于科普建议，不构成医疗诊断；症状持续或加重请及时就医。",
    verboseLogs: false,
  },
);

/** 所有调用必须带有效 JWT，且至少有 mcp:read 作用域 */
const authedHandler = withMcpAuth(handler, verifyToken, {
  required: true,
  requiredScopes: ["mcp:read"],
});

export const GET = authedHandler;
export const POST = authedHandler;
