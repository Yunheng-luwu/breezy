"use client";

import { useRouter } from "next/navigation";
import { cn } from "@/lib/utils";

const RANK_STYLES = [
  "bg-amber-400 text-amber-950",
  "bg-slate-300 text-slate-800",
  "bg-orange-400 text-orange-950",
];

const CATEGORY_CN: Record<string, string> = {
  baduanjin: "八段锦",
  stretch: "疏肝拉伸",
  office: "办公室微动",
};

export interface RankRow {
  userId: number;
  action: string;
  category: string;
  score: number;
  reps: number;
  date: string;
  user: string;
}

/** 排行榜表格：整行可点击进入该用户该动作的成绩详情 */
export function RankList({ rows }: { rows: RankRow[] }) {
  const router = useRouter();

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b text-left text-xs text-muted-foreground">
            <th className="py-2 pr-4 font-medium">排名</th>
            <th className="py-2 pr-4 font-medium">用户</th>
            <th className="py-2 pr-4 font-medium">动作</th>
            <th className="py-2 pr-4 font-medium">得分</th>
            <th className="py-2 font-medium">日期</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row, i) => (
            <tr
              key={`${row.userId}-${row.action}-${i}`}
              onClick={() =>
                router.push(
                  `/rank/detail?uid=${row.userId}&action=${encodeURIComponent(row.action)}`,
                )
              }
              className="cursor-pointer border-b last:border-0 transition-colors hover:bg-accent/50"
            >
              <td className="py-3 pr-4">
                {i < 3 ? (
                  <span
                    className={cn(
                      "inline-flex h-7 w-7 items-center justify-center rounded-full text-xs font-bold",
                      RANK_STYLES[i],
                    )}
                  >
                    {i + 1}
                  </span>
                ) : (
                  <span className="inline-flex h-7 w-7 items-center justify-center text-xs text-muted-foreground">
                    {i + 1}
                  </span>
                )}
              </td>
              <td className="py-3 pr-4 text-ink">{row.user}</td>
              <td className="py-3 pr-4">
                {row.action}
                <span className="ml-2 rounded bg-accent px-1.5 py-0.5 text-xs text-accent-foreground">
                  {CATEGORY_CN[row.category] ?? row.category}
                </span>
              </td>
              <td className="py-3 pr-4 font-bold text-jade">{row.score}</td>
              <td className="py-3 text-muted-foreground">{row.date}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
