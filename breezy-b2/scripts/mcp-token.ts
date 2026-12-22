/**
 * 生成 MCP 演示令牌（HS256，密钥来自 .env.local 的 MCP_JWT_SECRET）。
 * 用法：
 *   npm run mcp:token -- <userId>                              # 7 天只读令牌（外部演示）
 *   npm run mcp:token -- 1 --scopes mcp:read,mcp:propose --ttl 5m   # 站内 Agent 风格
 * 把输出的 token 填进 MCP Inspector 的 Authorization header 即可连 /api/mcp。
 */
import { signMcpToken, type McpScope } from "../src/lib/mcp/token";

function parseArgs(argv: string[]) {
  const positional: string[] = [];
  let scopes = "mcp:read";
  let ttl = "7d";
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--scopes") scopes = argv[++i] ?? scopes;
    else if (a === "--ttl") ttl = argv[++i] ?? ttl;
    else positional.push(a);
  }
  return {
    userId: positional[0],
    scopes: scopes.split(",").map((s) => s.trim()).filter(Boolean) as McpScope[],
    ttl,
  };
}

async function main() {
  const { userId, scopes, ttl } = parseArgs(process.argv.slice(2));
  if (!userId) {
    console.error(
      "用法: npm run mcp:token -- <userId> [--scopes mcp:read,mcp:propose] [--ttl 7d]",
    );
    process.exit(1);
  }
  if (!process.env.MCP_JWT_SECRET) {
    console.error("错误：.env.local 缺少 MCP_JWT_SECRET");
    process.exit(1);
  }
  const token = await signMcpToken(userId, scopes, ttl);
  console.log(token);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
