import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

/**
 * 「今日调养」板块已拆分到各模块，旧链接统一跳到 AI 助手，避免 404：
 * 中药图鉴 → 饮食推荐、每日一穴 → 居家保健、今日待办 → 生活节律、我的状态 → 个人中心
 */
export default function HomePage() {
  redirect("/assistant");
}
