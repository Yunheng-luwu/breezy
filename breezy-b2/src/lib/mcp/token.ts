/**
 * MCP 短期令牌：HS256 对称签名（jose）
 * - 身份（userId）与权限（scopes）都只放在签名载荷里，schema/参数中不出现 userId
 * - 站内 Agent 每轮现签 5 分钟、带 mcp:read + mcp:propose；外部演示令牌 7 天、默认只读
 * - 密钥只存环境变量 MCP_JWT_SECRET，不入库、不进仓库
 */
import { SignJWT, jwtVerify } from "jose";

const ISSUER = "songxu-breezy";
const AUDIENCE = "songxu-mcp";

export type McpScope = "mcp:read" | "mcp:propose";

/** 运行时取密钥（模块级不缓存，便于热更新 .env.local 后生效） */
function getSecret(): Uint8Array {
  const raw = process.env.MCP_JWT_SECRET;
  if (!raw) throw new Error("MCP_JWT_SECRET is missing");
  return new TextEncoder().encode(raw);
}

export async function signMcpToken(
  userId: string,
  scopes: McpScope[],
  ttl: string = "5m",
): Promise<string> {
  return new SignJWT({ scopes })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(userId) // 身份只放在签名载荷
    .setIssuer(ISSUER)
    .setAudience(AUDIENCE)
    .setIssuedAt()
    .setExpirationTime(ttl)
    .sign(getSecret());
}

export async function verifyMcpToken(
  token: string,
): Promise<{ userId: string; scopes: string[] }> {
  const { payload } = await jwtVerify(token, getSecret(), {
    issuer: ISSUER,
    audience: AUDIENCE,
  });
  if (!payload.sub) throw new Error("invalid token subject");
  const scopes = Array.isArray(payload.scopes)
    ? payload.scopes.map((s) => String(s))
    : [];
  return { userId: payload.sub, scopes };
}
