"use client";

/**
 * AI 助手（AI SDK v5 useChat）
 * - 对接 /api/agent（流式 + tool calling + 结构化卡片）
 * - 渲染 15 种卡片，确认卡点击后才写库
 */
import { useState, useMemo, useEffect, useRef, type FormEvent } from "react";
import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport, type UIMessage } from "ai";
import { Send, StopCircle, Sparkles, Plus, History, ChevronLeft, ChevronRight, Mic, Volume2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { AgentCards, type AgentCardData } from "@/components/agent-cards";
import { ToolSteps, type ToolStep } from "@/components/tool-steps";
import { embedQuery, warmupModel } from "@/lib/rag-client";
import { useVoiceInput, useSpeech, extractMessageText } from "@/lib/hooks/use-voice";
import Link from "next/link";
import { ChatSidebar } from "@/components/chat-sidebar";
import { cn } from "@/lib/utils";

/**
 * 输入框上方的常驻快捷提示词（标签短、发送完整问句）
 * 覆盖每个板块的核心功能，顺序与侧栏导航一致：
 * AI 助手 → 居家保健（穴位 / 泡脚）→ 饮食 → 穿衣
 * → 生活节律（睡眠 / 待办）→ 功法带练 → 情绪解压 → 健康记录 → 个人中心
 */
const QUICK_PROMPTS = [
  { icon: "✨", label: "你能做什么", text: "你能帮我做哪些养生调理？" },
  { icon: "🌿", label: "今日怎么调", text: "今天这个节气我该怎么调养？" },
  { icon: "🦶", label: "肩颈按哪里", text: "久坐肩颈僵硬，按哪个穴位比较合适？" },
  { icon: "🛁", label: "泡脚怎么配", text: "最近失眠、手脚冰凉，泡脚用什么药材？" },
  { icon: "🍵", label: "今天吃什么", text: "今天吃什么比较养肝？" },
  { icon: "🌤️", label: "今天穿什么", text: "今天天气怎么样，穿什么合适？" },
  { icon: "🌙", label: "失眠怎么调", text: "我最近失眠多梦，怎么调理？" },
  { icon: "🧘", label: "八段锦怎么练", text: "八段锦该怎么练？" },
  { icon: "🌬️", label: "烦躁怎么缓", text: "最近容易烦躁、爱叹气，有什么立刻能做的缓解方法？" },
  { icon: "📝", label: "加个待办", text: "帮我把「今晚10点泡脚」加进待办" },
  { icon: "📋", label: "记个症状", text: "帮我记一下今天有点头晕、嗓子干" },
  { icon: "🧭", label: "我的体质", text: "我是什么体质？平时要注意什么？" },
];

const SUGGESTIONS = [
  "最近总胸闷、爱叹气，怎么调理？",
  "今天吃什么比较养肝？",
  "八段锦该怎么练？",
  "帮我把「今晚10点泡脚」加进待办",
  "我失眠多梦，推荐按哪个穴位？",
];

/** 提取文本 */
function getMessageText(m: UIMessage): string {
  return (m.parts ?? [])
    .filter((p): p is { type: "text"; text: string } => p.type === "text")
    .map((p) => p.text)
    .join("");
}

/** 提取一轮消息里的卡片 */
function getMessageCards(m: UIMessage): AgentCardData[] {
  const cards: AgentCardData[] = [];
  for (const p of (m.parts ?? []) as Array<{ type: string; data?: unknown }>) {
    if (p.type === "data-cards") {
      const data = p.data as { cards?: AgentCardData[] } | undefined;
      if (data?.cards) cards.push(...data.cards);
    }
  }
  return cards;
}

/** 提取安全等级（急症拦截） */
function getMessageSafety(m: UIMessage): string | undefined {
  for (const p of (m.parts ?? []) as Array<{ type: string; data?: unknown }>) {
    if (p.type === "data-safety") {
      const data = p.data as { level?: string } | undefined;
      if (data?.level) return data.level;
    }
  }
  return undefined;
}

/** 提取会话 id */
function getMessageSession(m: UIMessage): number | undefined {
  for (const p of (m.parts ?? []) as Array<{ type: string; data?: unknown }>) {
    if (p.type === "data-session") {
      const data = p.data as { sessionId?: number } | undefined;
      if (data?.sessionId) return data.sessionId;
    }
  }
  return undefined;
}

/** 提取本轮 AI 的工具调用步骤（思考过程可视化） */
function getToolInvocations(m: UIMessage): ToolStep[] {
  const out: ToolStep[] = [];
  for (
    const p of (m.parts ?? []) as Array<{
      type?: string;
      toolName?: string;
      state?: string;
      toolCallId?: string;
    }>
  ) {
    if (typeof p.type === "string" && p.type.startsWith("tool-") && p.type !== "tool-") {
      out.push({
        toolName: p.type.slice(5),
        state: p.state ?? "",
        toolCallId: p.toolCallId ?? p.type,
      });
    } else if (p.type === "dynamic-tool" && p.toolName) {
      out.push({
        toolName: p.toolName,
        state: p.state ?? "",
        toolCallId: p.toolCallId ?? p.toolName,
      });
    }
  }
  return out;
}

/** 提取 RAG 溯源来源 + 知识图谱关联推理路径 */
function getMessageRag(m: UIMessage):
  | {
      query?: string;
      sources: Array<{ source: string; category: string; score: number }>;
      graphPath?: string[];
    }
  | undefined {
  for (const p of (m.parts ?? []) as Array<{ type?: string; data?: unknown }>) {
    if (p.type === "data-rag") {
      const d = p.data as
        | {
            query?: string;
            sources?: Array<{ source: string; category: string; score: number }>;
            graphPath?: string[];
          }
        | undefined;
      if (d?.sources?.length || d?.graphPath?.length)
        return { query: d.query, sources: d.sources ?? [], graphPath: d.graphPath };
    }
  }
  return undefined;
}

/** 渲染 RAG 来源标签 + 知识图谱关联推理路径（推理链溯源） */
function RagSources({
  rag,
}: {
  rag: {
    sources: Array<{ source: string; category: string; score: number }>;
    graphPath?: string[];
  };
}) {
  return (
    <div className="mt-2 rounded-lg border border-dashed border-primary/25 bg-primary/[0.03] px-3 py-2">
      {rag.sources.length > 0 && (
        <>
          <p className="mb-1 text-[11px] font-medium text-primary/70">
            📚 参考来源（知识库语义检索）
          </p>
          <ul className="flex flex-wrap gap-1.5">
            {rag.sources.map((s, i) => (
              <li
                key={i}
                className="inline-flex items-center gap-1 rounded-full bg-background/70 px-2 py-0.5 text-[10px] text-muted-foreground"
                title={`相关度 ${s.score}%`}
              >
                <span className="text-foreground/70">{s.source}</span>
                <span className="text-primary/60">{s.score}%</span>
              </li>
            ))}
          </ul>
        </>
      )}
      {rag.graphPath && rag.graphPath.length > 0 && (
        <div className={rag.sources.length > 0 ? "mt-2 border-t border-primary/15 pt-2" : ""}>
          <p className="mb-1 text-[11px] font-medium text-primary/70">🔗 关联推理（知识图谱）</p>
          <ul className="space-y-0.5">
            {rag.graphPath.map((p, i) => (
              <li key={i} className="text-[10px] leading-relaxed text-muted-foreground">
                {p}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

/** 渲染 AI 正文：把 [板块名](/路径) 形式的链接变成可点击按钮 */
function RichText({ text }: { text: string }) {
  const re = /\[([^\]\n]{1,24})\]\((\/[a-z][a-z0-9\-/?=&%#]*)\)/gi;
  const nodes: React.ReactNode[] = [];
  let last = 0;
  let m: RegExpExecArray | null;
  let k = 0;
  while ((m = re.exec(text))) {
    if (m.index > last) nodes.push(text.slice(last, m.index));
    nodes.push(
      <Link
        key={k++}
        href={m[2]}
        className="mx-1 inline-flex items-center gap-1 rounded-full border-2 border-primary/50 bg-primary/10 px-3.5 py-1 text-sm font-semibold text-primary shadow-sm transition-all hover:scale-105 hover:bg-primary/15"
      >
        {m[1]} →
      </Link>,
    );
    last = m.index + m[0].length;
  }
  if (last < text.length) nodes.push(text.slice(last));
  return <>{nodes}</>;
}

export function Chat({ initialText }: { initialText?: string }) {
  const [input, setInput] = useState("");
  const [sessionId, setSessionId] = useState<number | undefined>();
  const [sessionsVersion, setSessionsVersion] = useState(0);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [desktopHistoryOpen, setDesktopHistoryOpen] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const quickRef = useRef<HTMLDivElement>(null);

  /** 快捷提示词左右翻页：一次滚过约 80% 可视宽度 */
  const scrollQuick = (dir: 1 | -1) => {
    const el = quickRef.current;
    if (!el) return;
    el.scrollBy({ left: dir * el.clientWidth * 0.8, behavior: "smooth" });
  };
  const initialSentRef = useRef(false);
  const ensuringRef = useRef<Promise<number | undefined> | null>(null);
  const [activeQ, setActiveQ] = useState(0);
  const [hoverQ, setHoverQ] = useState<number | null>(null);
  const [isEmbedding, setIsEmbedding] = useState(false);

  // ---- 语音交互（浏览器原生 Web Speech API，纯前端，优雅降级）----
  const [autoSpeak, setAutoSpeak] = useState(false);
  const micBaseRef = useRef(""); // 录音开始时输入框已有内容的快照，避免实时识别冲掉手动输入
  const wasMicListeningRef = useRef(false);
  const {
    supported: micSupported,
    listening: micListening,
    volume: micVolume,
    recognized: micRecognized,
    interim: micInterim,
    start: micStart,
    stop: micStop,
  } = useVoiceInput(() => {}); // 实时显示走 recognized/interim 派生，停止时统一写回 input
  // 录音中实时显示「原有内容 + 已确认 + 临时识别」，不写入 input state 以免与用户编辑冲突
  const micDisplay = micListening
    ? [micBaseRef.current, micRecognized, micInterim].filter(Boolean).join(" ")
    : input;
  // 录音结束（下降沿）时把已确认文本合并回 input，用户可继续编辑再发送
  useEffect(() => {
    if (wasMicListeningRef.current && !micListening) {
      const finalText = [micBaseRef.current, micRecognized].filter(Boolean).join(" ");
      setInput(finalText);
    }
    wasMicListeningRef.current = micListening;
  }, [micListening, micRecognized]);
  const handleMicStart = () => {
    micBaseRef.current = input;
    micStart();
  };
  const { supported: speakSupported, speaking, speak, cancel: speakCancel } = useSpeech();

  const transport = useMemo(
    () =>
      new DefaultChatTransport({
        api: "/api/agent",
      }),
    [],
  );

  const { messages, sendMessage, status, stop, error, setMessages } = useChat({
    transport,
    // 长回答/多工具调用时，流式消息更新批处理（100ms），缓解 React #185 最大更新深度超限
    experimental_throttle: 100,
    // 回答完成后，若开启自动播报则用浏览器语音合成朗读（纯前端，不上传文本）
    onFinish: ({ message }) => {
      if (autoSpeak && speakSupported) {
        const text = extractMessageText(message);
        if (text) speak(text);
      }
    },
    // 会话 id 统一由下方 messages 变更 effect 提取（data-session 到达即设，带 prev 守卫），
    // 不再在每个 data 片段的 onData 回调里 setState，减少流式期间的高频回调开销
  });

  const isLoading = status === "submitted" || status === "streaming" || isEmbedding;

  // 会话提问目录（对齐冻结版 buildChatQToc）：每条用户提问一个圆点
  const questions = useMemo(
    () =>
      messages
        .filter((m) => m.role === "user")
        .map((m) => getMessageText(m).replace(/\s+/g, " ").trim()),
    [messages],
  );

  // 用户消息 → 提问序号（供目录定位）
  const userIndexMap = useMemo(() => {
    const map = new Map<string, number>();
    let n = 0;
    for (const m of messages) if (m.role === "user") map.set(m.id, n++);
    return map;
  }, [messages]);

  const syncActiveQ = () => {
    const area = listRef.current;
    if (!area) return;
    const nodes = area.querySelectorAll<HTMLElement>("[data-qturn]");
    if (!nodes.length) return;
    const line = area.getBoundingClientRect().top + area.clientHeight * 0.25;
    let idx = 0;
    nodes.forEach((el, i) => {
      if (el.getBoundingClientRect().top <= line) idx = i;
    });
    if (area.scrollTop + area.clientHeight >= area.scrollHeight - 40) {
      idx = nodes.length - 1;
    }
    setActiveQ((prev) => (prev === idx ? prev : idx));
  };

  const jumpToQuestion = (i: number) => {
    const area = listRef.current;
    if (!area) return;
    const el = area.querySelector<HTMLElement>(`[data-qturn="${i}"]`);
    if (!el) return;
    const top =
      el.getBoundingClientRect().top -
      area.getBoundingClientRect().top +
      area.scrollTop -
      60;
    area.scrollTo({ top: Math.max(0, top), behavior: "smooth" });
  };

  useEffect(() => {
    syncActiveQ();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [messages, status]);

  // 从流式返回中捕获会话 id，后续轮次复用同一会话；新会话创建后刷新侧栏
  useEffect(() => {
    for (const m of messages) {
      const sid = m.role === "assistant" ? getMessageSession(m) : undefined;
      if (sid && sid !== sessionId) {
        setSessionId(sid);
        setSessionsVersion((v) => v + 1);
        break;
      }
    }
  }, [messages, sessionId]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, status]);

  // 确保当前有一个会话 id：已有则复用，没有则先建一个，保证多轮写进同一会话
  const ensureSession = async (): Promise<number | undefined> => {
    if (sessionId) return sessionId;
    if (ensuringRef.current) return ensuringRef.current;
    const task = (async () => {
      try {
        const res = await fetch("/api/chat-sessions", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({}),
        });
        const json = (await res.json()) as {
          ok?: boolean;
          data?: { id?: number };
        };
        const id = json?.data?.id;
        if (json?.ok && id) {
          setSessionId(id);
          setSessionsVersion((v) => v + 1);
          return id;
        }
      } catch {
        /* 建会话失败时退回服务端自动建会话 */
      } finally {
        ensuringRef.current = null;
      }
      return undefined;
    })();
    ensuringRef.current = task;
    return task;
  };

  const submitText = async (text: string) => {
    const t = text.trim();
    if (!t || isLoading || isEmbedding) return;
    setInput("");
    setIsEmbedding(true);
    try {
      // 浏览器端算 query 向量（RAG 语义检索）；失败则不带，后端自动降级关键词检索
      const queryVector = await embedQuery(t);
      // 每轮显式带上会话 id，保证多轮对话写进同一会话
      const sid = await ensureSession();
      const body: Record<string, unknown> = {};
      if (sid) body.sessionId = sid;
      if (queryVector?.length) body.queryVector = queryVector;
      sendMessage({ text: t }, { body });
    } finally {
      setIsEmbedding(false);
    }
  };

  // 携带 q（如从情绪页「AI 树洞」跳转）进入时，自动发出第一句，仅一次
  useEffect(() => {
    if (initialSentRef.current || !initialText || messages.length > 0) return;
    initialSentRef.current = true;
    submitText(initialText);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialText, messages.length]);

  // 后台预热 RAG 语义检索模型（浏览器端 WASM），首次发消息时不卡顿
  useEffect(() => {
    warmupModel();
  }, []);

  const handleSubmit = (e?: FormEvent) => {
    e?.preventDefault();
    submitText(input);
  };

  const newChat = () => {
    setMessages([]);
    setSessionId(undefined);
    setInput("");
    ensuringRef.current = null;
    try {
      sessionStorage.removeItem("breezy_chat_sid");
    } catch {
      /* 忽略隐私模式限制 */
    }
  };

  // 侧栏切换会话：拉取历史消息灌入 useChat；null = 新对话
  const selectSession = async (id: number | null) => {
    if (id === null) {
      newChat();
      return;
    }
    if (id === sessionId) return;
    try {
      const res = await fetch(`/api/chat-sessions?id=${id}`);
      const json = (await res.json()) as {
        ok?: boolean;
        data?: Array<{ id: number; role: string; content: string; cards?: AgentCardData[] | null }>;
      };
      if (!json?.ok) return;
      // 历史消息同步还原卡片/板块导航，否则重进会话链接会消失
      const history: UIMessage[] = (json.data ?? []).map((m) => ({
        id: String(m.id),
        role: m.role as UIMessage["role"],
        parts: [
          { type: "text", text: m.content },
          ...(m.cards?.length
            ? [{ type: "data-cards" as const, data: { cards: m.cards } }]
            : []),
        ],
      }));
      setMessages(history);
      setSessionId(id);
      setInput("");
      try {
        sessionStorage.setItem("breezy_chat_sid", String(id));
      } catch {
        /* 忽略隐私模式限制 */
      }
    } catch {
      /* 切换失败保持当前会话 */
    }
  };

  // 刷新/从其它页跳回时恢复上次会话，避免同一话题被拆成多条历史
  useEffect(() => {
    // 携带新问题（?q=）进入时按新对话处理
    if (initialText) return;
    try {
      const saved = Number(sessionStorage.getItem("breezy_chat_sid"));
      if (saved > 0) void selectSession(saved);
    } catch {
      /* 忽略隐私模式限制 */
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 记住当前会话，供刷新后恢复
  useEffect(() => {
    if (!sessionId) return;
    try {
      sessionStorage.setItem("breezy_chat_sid", String(sessionId));
    } catch {
      /* 忽略隐私模式限制 */
    }
  }, [sessionId]);

  return (
    <div className="flex h-full">
      <div className="flex h-full min-w-0 flex-1 flex-col">
      {/* 顶部 */}
      <div className="flex items-center justify-between border-b px-4 py-3">
        <div className="flex min-w-0 items-center gap-2">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
            <Sparkles className="h-4 w-4" />
          </span>
          <div className="min-w-0">
            <p className="truncate text-sm font-medium">小松 · AI 健康助手</p>
            <p className="truncate text-[11px] text-muted-foreground">
              中医知识库 · 23 项工具 · 个性化调理
            </p>
          </div>
        </div>
        {/* 新对话与历史会话统一收在右侧 */}
        <div className="flex shrink-0 items-center gap-1">
          <Button
            variant="ghost"
            size="icon"
            className="md:hidden"
            aria-label="历史会话"
            onClick={() => setSidebarOpen(true)}
          >
            <History className="h-4 w-4" />
          </Button>
          {!desktopHistoryOpen && (
            <Button
              variant="ghost"
              size="icon"
              className="hidden md:inline-flex"
              aria-label="展开历史会话"
              title="历史会话"
              onClick={() => setDesktopHistoryOpen(true)}
            >
              <History className="h-4 w-4" />
            </Button>
          )}
          <Button
            variant="outline"
            size="sm"
            onClick={newChat}
            className={cn(
              "border-primary/40 bg-primary/5 text-primary hover:bg-primary/10 hover:text-primary",
              (desktopHistoryOpen || sidebarOpen) && "hidden",
            )}
          >
            <Plus className="mr-1 h-4 w-4" /> 新对话
          </Button>
        </div>
      </div>

      {/* 消息列表 + 会话提问目录 */}
      <div className="relative flex min-h-0 flex-1">
        {questions.length >= 2 && (
          <nav
            aria-label="本次提问目录"
            onMouseLeave={() => setHoverQ(null)}
            className="absolute bottom-28 left-2 top-24 z-10 hidden w-5 flex-col items-center justify-center gap-3 md:flex"
          >
            {questions.map((q, i) => {
              const center = hoverQ ?? activeQ;
              const d = i - center;
              const scale = 1 + 0.9 * Math.exp(-(d * d) / (2 * 0.85 * 0.85));
              return (
                <button
                  key={i}
                  type="button"
                  title={q}
                  aria-label={q.slice(0, 30)}
                  onMouseEnter={() => setHoverQ(i)}
                  onClick={() => jumpToQuestion(i)}
                  style={{ transform: `scale(${scale.toFixed(3)})` }}
                  className={cn(
                    "h-2 w-2 shrink-0 rounded-full transition-[transform,background-color] duration-100",
                    i === activeQ
                      ? "bg-primary"
                      : "bg-[#6b4e2e]/25 hover:bg-[#6b4e2e]/45",
                  )}
                />
              );
            })}
          </nav>
        )}

        <div
          ref={listRef}
          onScroll={syncActiveQ}
          className={cn(
            "flex-1 space-y-4 overflow-y-auto p-4 scrollbar-thin",
            questions.length >= 2 && "md:pl-12",
          )}
        >
        {messages.length === 0 && (
          <div className="mx-auto mt-10 max-w-lg text-center">
            <p className="text-4xl">🌿</p>
            <p className="mt-3 text-base font-medium">你好，我是小松</p>
            <p className="mt-1 text-sm text-muted-foreground">
              说说你最近的身体感受，我会从中医知识库出发，给你可执行的调理建议。
            </p>
            <div className="mt-5 flex flex-wrap justify-center gap-2">
              {SUGGESTIONS.map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => submitText(s)}
                  className="rounded-full border bg-card px-3 py-1.5 text-xs text-muted-foreground transition-colors hover:border-primary hover:text-foreground"
                >
                  {s}
                </button>
              ))}
            </div>
          </div>
        )}

        {messages.map((m) => {
          const text = getMessageText(m);
          const cards = m.role === "assistant" ? getMessageCards(m) : [];
          const safety = m.role === "assistant" ? getMessageSafety(m) : undefined;
          const toolSteps = m.role === "assistant" ? getToolInvocations(m) : [];
          const rag = m.role === "assistant" ? getMessageRag(m) : undefined;
          if (!text && cards.length === 0 && toolSteps.length === 0) return null;
          const isUser = m.role === "user";
          return (
            <div
              key={m.id}
              data-qturn={isUser ? userIndexMap.get(m.id) : undefined}
              className={cn("flex gap-2", isUser ? "justify-end" : "justify-start")}
            >
              {!isUser && (
                <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs">
                  🌿
                </span>
              )}
              <div className={cn("max-w-[85%]", isUser && "order-first")}>
                {safety && (
                  <div className="mb-2 rounded-xl border border-destructive/40 bg-destructive/10 px-4 py-3">
                    <p className="text-sm font-semibold text-destructive">
                      急症提醒 · 请优先就医
                    </p>
                    <p className="mt-1 text-xs text-destructive/80">
                      以下内容仅为紧急情况下的初步指引，请立即拨打 120 或前往急诊，本助手不能替代医生诊断。
                    </p>
                  </div>
                )}
                {!isUser && toolSteps.length > 0 && <ToolSteps steps={toolSteps} />}
                {text && (
                  <div
                    className={cn(
                      "whitespace-pre-wrap rounded-2xl px-4 py-2.5 text-sm leading-relaxed",
                      isUser ? "bg-primary text-primary-foreground" : "bg-muted",
                    )}
                  >
                    {isUser ? text : <RichText text={text} />}
                  </div>
                )}
                {!isUser && text && speakSupported && (
                  <button
                    type="button"
                    onClick={() => {
                      const t = extractMessageText(m);
                      if (!t) return;
                      if (speaking) speakCancel();
                      else speak(t);
                    }}
                    className="mt-1 inline-flex items-center gap-1 text-[11px] text-muted-foreground transition-colors hover:text-primary"
                    title="朗读本条回答（浏览器本地语音合成，文本不上传）"
                  >
                    <Volume2 className="h-3 w-3" />
                    朗读
                  </button>
                )}
                {cards.length > 0 && <AgentCards cards={cards} />}
                {!isUser &&
                  rag &&
                  (rag.sources.length > 0 || (rag.graphPath?.length ?? 0) > 0) && <RagSources rag={rag} />}
              </div>
            </div>
          );
        })}

        {isLoading && (
          <div className="flex gap-2">
            <span className="mt-0.5 flex h-7 w-7 items-center justify-center rounded-full bg-primary/10 text-xs">
              🌿
            </span>
            <div className="rounded-2xl bg-muted px-4 py-3">
              <span className="flex gap-1">
                <i className="h-1.5 w-1.5 animate-bounce rounded-full bg-muted-foreground/60 [animation-delay:-0.2s]" />
                <i className="h-1.5 w-1.5 animate-bounce rounded-full bg-muted-foreground/60 [animation-delay:-0.1s]" />
                <i className="h-1.5 w-1.5 animate-bounce rounded-full bg-muted-foreground/60" />
              </span>
            </div>
          </div>
        )}

        {error && (
          <div className="flex justify-center">
            <p className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
              出错了：{error.message}
            </p>
          </div>
        )}
        <div ref={bottomRef} />
        </div>
      </div>

      {/* 输入区 */}
      <form onSubmit={handleSubmit} className="border-t p-4">
        {/* 快捷提示词：常驻在输入框上方，点击直接发送 */}
        <div className="relative mb-3 md:px-8">
          <button
            type="button"
            onClick={() => scrollQuick(-1)}
            aria-label="向左翻页"
            className="absolute left-0 top-1/2 z-10 hidden h-7 w-7 -translate-y-1/2 items-center justify-center rounded-full border bg-card/95 text-muted-foreground shadow transition-colors hover:border-primary hover:text-primary md:flex"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <div
            ref={quickRef}
            className="flex gap-2 overflow-x-auto pb-1 [scrollbar-width:none] md:overflow-x-hidden [&::-webkit-scrollbar]:hidden"
          >
            {QUICK_PROMPTS.map((p) => (
              <button
                key={p.label}
                type="button"
                disabled={isLoading}
                onClick={() => submitText(p.text)}
                title={p.text}
                className="flex shrink-0 items-center gap-1.5 rounded-full border bg-card px-3 py-1.5 text-xs text-muted-foreground transition-colors hover:border-primary hover:text-foreground disabled:opacity-40"
              >
                <span>{p.icon}</span>
                {p.label}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => scrollQuick(1)}
            aria-label="向右翻页"
            className="absolute right-0 top-1/2 z-10 hidden h-7 w-7 -translate-y-1/2 items-center justify-center rounded-full border bg-card/95 text-muted-foreground shadow transition-colors hover:border-primary hover:text-primary md:flex"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
        <div className="flex items-end gap-2">
          <Textarea
            value={micDisplay}
            onChange={(e) => setInput(e.target.value)}
            placeholder="说说你最近的感受，例如「最近总失眠、容易烦躁」…"
            className="min-h-[44px] resize-none"
            rows={1}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                handleSubmit();
              }
            }}
          />
          {!isLoading && micSupported && (
            <Button
              type="button"
              variant="outline"
              size="icon"
              onClick={micListening ? micStop : handleMicStart}
              title={micListening ? "停止录音" : "语音输入"}
              className={
                micListening
                  ? "relative border-red-500 bg-red-50 text-red-600 shadow-[0_0_0_3px_rgba(239,68,68,0.18)] animate-pulse"
                  : ""
              }
            >
              {micListening ? (
                <span className="flex h-4 items-end gap-[2px]">
                  {[0, 1, 2, 3].map((i) => {
                    // 静音时所有柱子等高（~4px），说话时随音量升高，加相位让跳动自然
                    const h = Math.max(
                      4,
                      16 * (0.25 + micVolume * (0.55 + 0.45 * Math.abs(Math.sin(i * 1.7)))),
                    );
                    return (
                      <span
                        key={i}
                        className="w-[3px] rounded-full bg-red-500"
                        style={{ height: `${h}px`, transition: "height 90ms ease-out" }}
                      />
                    );
                  })}
                </span>
              ) : (
                <Mic className="h-4 w-4" />
              )}
            </Button>
          )}
          {isLoading ? (
            <Button type="button" variant="outline" size="icon" onClick={stop}>
              <StopCircle className="h-4 w-4" />
            </Button>
          ) : (
            <Button type="submit" size="icon" disabled={!input.trim()}>
              <Send className="h-4 w-4" />
            </Button>
          )}
        </div>
        <div className="mt-1.5 flex items-center justify-between gap-2">
          <p className="text-[11px] text-muted-foreground">
            内容仅作养生参考，不能替代医生诊断；出现急症请及时就医。
          </p>
          {speakSupported && (
            <button
              type="button"
              onClick={() => setAutoSpeak((v) => !v)}
              className={cn(
                "inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] transition-colors",
                autoSpeak
                  ? "border-primary text-primary"
                  : "border-transparent text-muted-foreground hover:text-foreground",
              )}
              title="回答完成后自动语音播报（浏览器本地合成，文本不上传）"
            >
              <Volume2 className="h-3 w-3" />
              {autoSpeak ? "播报开" : "播报关"}
            </button>
          )}
        </div>
      </form>
      </div>

      {/* 历史会话（新对话 + 历史列表统一放在右侧） */}
      <ChatSidebar
        currentId={sessionId}
        onSelect={selectSession}
        refreshKey={sessionsVersion}
        mobileOpen={sidebarOpen}
        onCloseMobile={() => setSidebarOpen(false)}
        desktopOpen={desktopHistoryOpen}
        onCloseDesktop={() => setDesktopHistoryOpen(false)}
      />
    </div>
  );
}
