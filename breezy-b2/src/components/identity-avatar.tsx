"use client";

import { useState } from "react";
import { X } from "lucide-react";

/** 点击头像时通知资料编辑器展开（个人中心页内联动） */
export const IDENTITY_EDIT_EVENT = "breezy:edit-identity";

export function IdentityAvatar({
  avatar,
  name,
  interactive = true,
}: {
  avatar?: string | null;
  name: string;
  /** 未登录时只展示，不可点击 */
  interactive?: boolean;
}) {
  const [viewOpen, setViewOpen] = useState(false);
  const uploaded = avatar?.startsWith("/uploads/");
  const inner = uploaded ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={avatar ?? ""} alt={`${name}的头像`} className="h-full w-full object-cover" />
  ) : (
    avatar || "🌿"
  );

  if (!interactive) {
    return (
      <div className="flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-full bg-primary text-4xl text-primary-foreground">
        {inner}
      </div>
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setViewOpen(true)}
        title="查看头像"
        aria-label="查看头像"
        className="group relative flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-full bg-primary text-4xl text-primary-foreground transition hover:ring-2 hover:ring-primary/40 hover:ring-offset-2"
      >
        {inner}
        <span className="absolute inset-0 hidden items-center justify-center bg-black/35 text-xs text-white group-hover:flex">
          查看
        </span>
      </button>

      {/* 抖音式方形头像大图 */}
      {viewOpen && (
        <div
          className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-black/85 p-4"
          onClick={() => setViewOpen(false)}
        >
          <button
            type="button"
            onClick={() => setViewOpen(false)}
            aria-label="关闭"
            className="absolute right-5 top-5 rounded-full p-2 text-white/80 transition hover:bg-white/10 hover:text-white"
          >
            <X className="h-6 w-6" />
          </button>

          <div
            className="aspect-square w-[min(86vw,420px)] overflow-hidden rounded-lg bg-primary"
            onClick={(e) => e.stopPropagation()}
          >
            {uploaded ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={avatar ?? ""}
                alt={`${name}的头像`}
                className="h-full w-full object-cover"
              />
            ) : (
              <div className="flex h-full w-full items-center justify-center text-[140px] leading-none text-primary-foreground">
                {avatar || "🌿"}
              </div>
            )}
          </div>

          <div className="mt-5 flex items-center gap-3" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              onClick={() => {
                setViewOpen(false);
                window.dispatchEvent(new Event(IDENTITY_EDIT_EVENT));
              }}
              className="rounded-full bg-primary px-5 py-2 text-sm text-primary-foreground transition hover:bg-primary/90"
            >
              更换头像
            </button>
            <button
              type="button"
              onClick={() => setViewOpen(false)}
              className="rounded-full border border-white/40 px-5 py-2 text-sm text-white/90 transition hover:bg-white/10"
            >
              关闭
            </button>
          </div>
        </div>
      )}
    </>
  );
}
