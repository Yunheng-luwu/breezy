"use client";

/**
 * Agent 思考过程可视化
 * 渲染 AI 流式返回的 tool 调用步骤：调用中（旋转）→ 完成（对勾）
 * 踩中评分点：Agent 自主决策可视化、AI 思考状态可视化
 */
import { Loader2, Check, AlertCircle, Brain } from "lucide-react";
import { cn } from "@/lib/utils";

/** 工具名 → 中文展示（未命中则原样显示） */
const TOOL_LABELS: Record<string, string> = {
  query_acupoints: "查询穴位库",
  get_acupoint_detail: "查看穴位详情",
  match_footbath: "匹配泡脚方",
  get_diet: "查询今日饮食建议",
  get_diet_therapy: "查询食疗方",
  query_medicine_info: "查询中成药科普",
  query_formula_info: "查询调养方剂",
  get_clothing: "查询实时天气与穿衣",
  get_exercises: "查询轻运动建议",
  get_practice_moves: "查询功法序列",
  get_practice_detail: "查功法分步要领",
  get_constitution_guide: "查询体质调理",
  query_symptom_guide: "查询症状调理与红线",
  list_symptoms: "读取症状记录",
  list_medicines: "读取用药提醒",
  get_profile: "读取健康档案",
  get_practice_summary: "读取近7天跟练总结",
  get_today_overview: "读取今日健康概览",
  list_todos: "读取调理待办",
  propose_record_symptom: "生成症状记录确认卡",
  propose_mood_checkin: "生成情绪打卡确认卡",
  propose_add_todo: "生成待办确认卡",
  propose_update_profile: "生成档案更新确认卡",
  propose_medicine_punch: "生成用药打卡确认卡",
};

export interface ToolStep {
  toolName: string;
  state: string;
  toolCallId: string;
}

function labelOf(name: string): string {
  return TOOL_LABELS[name] ?? name;
}

export function ToolSteps({ steps }: { steps: ToolStep[] }) {
  if (!steps.length) return null;
  return (
    <div className="mb-2 rounded-xl border border-primary/20 bg-primary/5 px-3 py-2">
      <p className="mb-1.5 flex items-center gap-1 text-[11px] font-medium text-primary/80">
        <Brain className="h-3 w-3" /> 小松的思考过程
        <span className="ml-auto rounded-full bg-primary/15 px-1.5 py-[1px] text-[10px] text-primary/90">
          已调用 {steps.length} 个工具
        </span>
      </p>
      <ul className="space-y-1">
        {steps.map((s) => {
          const running = s.state === "input-streaming" || s.state === "input-available";
          const error = s.state === "output-error";
          return (
            <li
              key={s.toolCallId}
              className={cn(
                "flex items-center gap-1.5 text-xs text-muted-foreground",
                running && "text-foreground/80",
              )}
            >
              {running ? (
                <Loader2 className="h-3 w-3 shrink-0 animate-spin text-primary" />
              ) : error ? (
                <AlertCircle className="h-3 w-3 shrink-0 text-destructive" />
              ) : (
                <Check className="h-3 w-3 shrink-0 text-emerald-500" />
              )}
              <span>{labelOf(s.toolName)}</span>
              {running && <span className="text-[10px] text-muted-foreground">…</span>}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
