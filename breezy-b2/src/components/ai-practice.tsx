"use client";

/**
 * AI 摄像头跟练（MediaPipe 姿态识别）
 * - 懒加载：用户点击「开始 AI 跟练」后才挂载核心组件
 * - 纯前端推理：视频只进本地 canvas 推理，不上传
 * - 引擎：/js/ai-pose.js（window.AIPose），模型按需从 /ai-models 加载
 */
import dynamic from "next/dynamic";
import { useCallback, useEffect, useRef, useState } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/utils";

export interface AiMoveOption {
  name: string;
  video: string;
}

interface AiPracticeProps {
  moves: AiMoveOption[];
  defaultMove?: string;
  /** 整套模式：摄像头只开一次，逐式推进，自动换示范视频与该式评分阈值 */
  routine?: boolean;
}

interface AIPoseEngine {
  start: (
    video: HTMLVideoElement,
    canvas: HTMLCanvasElement,
    opts: {
      action?: string;
      onScore?: (score: number, level?: string) => void;
      onRep?: (n: number, target?: number, problems?: string[]) => void;
      onStatus?: (text: string) => void;
      onSubtitle?: (text: string | null) => void;
    },
  ) => Promise<void>;
  stop: () => void;
  setAction: (name: string) => void;
  setVoiceEnabled?: (v: boolean) => void;
  setRate?: (r: number) => void;
  setRepeat?: (v: boolean) => void;
  diag?: () => {
    running: boolean;
    delegate: string;
    frames: number;
    detOK: number;
    pts: number;
    video: string;
    canvas: string;
    inferErr: string;
    handErr: string;
    drawErr: string;
  };
}

declare global {
  interface Window {
    AIPose?: AIPoseEngine;
  }
}

type Phase = "idle" | "loading" | "running" | "error";

// 带版本串：引擎改动后强制浏览器重新拉取，避免旧缓存导致自适应逻辑不生效
const AI_SCRIPT_SRC = "/js/ai-pose.js?v=20261222c";

// 测量模式：URL 带 ?posebug=1 时才在界面上暴露识别读数，正常演示不显示
const POSE_DEBUG =
  typeof window !== "undefined" &&
  new URLSearchParams(window.location.search).get("posebug") === "1";

let scriptPromise: Promise<void> | null = null;

function loadAIPose(): Promise<void> {
  if (window.AIPose) return Promise.resolve();
  if (scriptPromise) return scriptPromise;
  scriptPromise = new Promise<void>((resolve, reject) => {
    const exist = document.querySelector<HTMLScriptElement>(
      `script[src="${AI_SCRIPT_SRC}"]`,
    );
    if (exist) {
      exist.addEventListener("load", () => resolve());
      exist.addEventListener("error", () => reject(new Error("AI 引擎加载失败")));
      return;
    }
    const script = document.createElement("script");
    script.src = AI_SCRIPT_SRC;
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => {
      scriptPromise = null;
      reject(new Error("AI 引擎加载失败，请刷新重试"));
    };
    document.head.appendChild(script);
  });
  return scriptPromise;
}

function scoreClass(score: number): string {
  if (score >= 80) return "text-jade";
  if (score >= 60) return "text-amber-400";
  return "text-red-500";
}

/** Web Speech API 的最小类型（避免 any；不同浏览器前缀不同，且 TS 标准库未必含） */
interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: ArrayLike<{
    isFinal: boolean;
    0: { transcript: string };
    length: number;
  }>;
}
interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((e: SpeechRecognitionEventLike) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}
type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

type VoiceCmd =
  | "safety"
  | "start"
  | "stop"
  | "restart"
  | "next"
  | "prev"
  | "mute"
  | "unmute"
  | "finish"
  | "slow"
  | "fast"
  | "normalSpeed";

/**
 * 语音指令白名单解析：只认固定口令，安全词（疼/晕/停下…）最高优先级。
 * 返回 null 表示非指令——忽略，不做自由对话、不编造回应。
 */
function parseVoiceCommand(raw: string): { cmd: VoiceCmd; label: string } | null {
  const t = raw.replace(/[\s，。,.!?！？、~～…]/g, "");
  if (!t) return null;
  if (/(疼|痛|晕|不舒服|难受|胸闷|喘不上|停下|受不了|救命|不行了)/.test(t))
    return { cmd: "safety", label: "安全停止" };
  if (/(开始|开启|开始跟练|起练)/.test(t)) return { cmd: "start", label: "开始" };
  if (/(停止|结束|别练|停了|不练了|暂停|停一下|稍停|歇一下|歇一歇|停一停|先停)/.test(t)) return { cmd: "stop", label: "停止" };
  if (/(重来|再练|重新|再来一遍|再来一次|再做一遍)/.test(t))
    return { cmd: "restart", label: "重来" };
  if (/(下一个动作|下个动作|换个动作|换动作|下一式|下一个|下式|往后|后面一式)/.test(t)) return { cmd: "next", label: "下一个动作" };
  if (/(上一个动作|上个动作|回到上一个|上一式|上一个|上式|往前|前面一式|回到上)/.test(t)) return { cmd: "prev", label: "上一个动作" };
  if (/(静音|关声音|闭嘴|别说话|语音关|关掉语音|关闭语音)/.test(t))
    return { cmd: "mute", label: "静音" };
  if (/(开声音|语音开|打开声音|大声点|开启语音|打开语音)/.test(t))
    return { cmd: "unmute", label: "开声音" };
  if (/(完成|整套结束|练完了|结束整套|全部完成)/.test(t))
    return { cmd: "finish", label: "完成整套" };
  if (/(慢一点|慢一些|慢些|慢点|放慢|减速|慢一下)/.test(t))
    return { cmd: "slow", label: "放慢示范" };
  if (/(快一点|快一些|快些|快点|加快|加速|快一下)/.test(t))
    return { cmd: "fast", label: "加快示范" };
  if (/(正常速度|原速|常速|一倍速|1倍速|恢复速度|正常语速)/.test(t))
    return { cmd: "normalSpeed", label: "正常速度" };
  return null;
}

export function AiPracticeCore({ moves, defaultMove, routine = false }: AiPracticeProps) {
  const initialMove = routine
    ? (moves[0]?.name ?? "")
    : (moves.find((m) => m.name === defaultMove)?.name ?? moves[0]?.name ?? "");
  const [action, setAction] = useState(initialMove);
  const [phase, setPhase] = useState<Phase>("idle");
  const [score, setScore] = useState(100);
  const [rep, setRep] = useState(0);
  const [targetRep, setTargetRep] = useState(0);
  const [status, setStatus] = useState("点击「开启摄像头」，对着示范练起来");
  const [error, setError] = useState<string | null>(null);
  // 整套模式：每式最好成绩汇总
  const [summary, setSummary] = useState<Record<string, { score: number; reps: number }> | null>(null);
  // AI 教练纠错建议（整套结束后对低分式子生成）
  const [coachAdvice, setCoachAdvice] = useState<string | null>(null);
  const [coachLoading, setCoachLoading] = useState(false);

  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const demoVideoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const runToken = useRef(0);
  const bestScoreRef = useRef(0);
  const scoreRef = useRef(100); // 最后一次得分，与右上角卡片保持一致
  const repCountRef = useRef(0);
  const lastProblemsRef = useRef<string[]>([]);
  const lastReportAt = useRef(0);
  const reportedRef = useRef(false);
  const diagTimer = useRef<ReturnType<typeof setInterval> | null>(null);
  const [liveDiag, setLiveDiag] = useState<string>("");
  const resultsRef = useRef<Record<string, { score: number; reps: number }>>({});
  // 整套自动切式用：当前式名（onRep 闭包用，避免拿到旧值）、自动切换开关、切换锁
  const actionRef = useRef(action);
  actionRef.current = action;
  const phaseRef = useRef(phase);
  phaseRef.current = phase;
  const [autoAdvance, setAutoAdvance] = useState(true);
  const autoAdvanceRef = useRef(autoAdvance);
  autoAdvanceRef.current = autoAdvance;
  const advancingRef = useRef(false);
  // 语音复述：远处跟练时听提示（默认开启）
  const [voiceOn, setVoiceOn] = useState(true);
  const [subtitle, setSubtitle] = useState<string | null>(null);
  // 长辈模式：语速 0.85、口令重复两遍、字号放大（纯增强，不卡流程）
  const [elderMode, setElderMode] = useState(false);
  const elderModeRef = useRef(elderMode);
  elderModeRef.current = elderMode;
  // 静音时震动反馈（不依赖语音）
  const vibrate = (ms: number) => {
    try { navigator.vibrate?.(ms); } catch { /* noop */ }
  };
  // 练前提示 / 收功提示：纯提示横幅，不拦截、不卡流程，几秒后自动消失
  const preTipTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const closingTipTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [preTip, setPreTip] = useState(false);
  const [closingTip, setClosingTip] = useState(false);
  // 单式完成弹窗：分数 + 本次练习累计扣分点
  const [singleResult, setSingleResult] = useState<{ score: number; reps: number; problems: string[] } | null>(null);
  const practiceProblemsRef = useRef<string[]>([]);
  const singleFinishedRef = useRef(false);
  const voiceOnRef = useRef(voiceOn);
  voiceOnRef.current = voiceOn;
  // 语音指令（白名单）：麦克风识别只用于匹配固定口令，不做自由对话
  const [micOn, setMicOn] = useState(false);
  const [heard, setHeard] = useState<string | null>(null);
  const [voiceErr, setVoiceErr] = useState<string | null>(null);
  const micOnRef = useRef(micOn);
  micOnRef.current = micOn;
  // 示范视频倍速：语音「慢一点/快一点」调节，0.5×~1.5×，默认 1×；换式时视频 key 变化会重挂载，需 effect 重新应用
  const [playbackRate, setPlaybackRate] = useState(1);
  const playbackRateRef = useRef(playbackRate);
  playbackRateRef.current = playbackRate;
  useEffect(() => {
    if (demoVideoRef.current) demoVideoRef.current.playbackRate = playbackRate;
  }, [playbackRate, action]);
  // 语音提示词按模式区分：单式无切换功能，不提示下一个动作/上一个动作/完成，避免说了被拒
  const voiceHint = routine
    ? "开始/停止/下一个动作/上一个动作/重来/慢一点/快一点/静音/完成"
    : "开始/停止/重来/慢一点/快一点/静音";
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const lastCmdAtRef = useRef(0);
  const lastNoMatchAtRef = useRef(0);
  const pausedForSpeechRef = useRef(false);
  const netFailCountRef = useRef(0);
  const execRef = useRef<(cmd: VoiceCmd, label: string) => void>(() => {});

  /** fire-and-forget 上报成绩（bestScore>0 且 repCount>0，间隔 ≥3s 节流） */
  const reportScore = useCallback((action: string) => {
    const score = bestScoreRef.current;
    const reps = repCountRef.current;
    if (score <= 0 || reps <= 0) return;
    const now = Date.now();
    if (now - lastReportAt.current < 3000) return;
    lastReportAt.current = now;
    fetch("/api/practice-scores", {
      method: "POST",
      body: JSON.stringify({ action, category: "baduanjin", score, reps }),
      headers: { "Content-Type": "application/json" },
    })
      .then(() => {
        if (!reportedRef.current) {
          reportedRef.current = true;
          setStatus((prev) => `${prev} · 成绩已计入排行榜`);
        }
      })
      .catch(() => undefined);
  }, []);

  const current = moves.find((m) => m.name === action) ?? moves[0];

  const releaseCamera = useCallback(() => {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
  }, []);

  const stop = useCallback(() => {
    runToken.current += 1;
    if (diagTimer.current) {
      clearInterval(diagTimer.current);
      diagTimer.current = null;
    }
    window.AIPose?.stop();
    releaseCamera();
    setLiveDiag("");
    setPhase("idle");
    reportScore(action);
    setStatus("已停止，可重新开启摄像头");
    if (preTipTimer.current) { clearTimeout(preTipTimer.current); preTipTimer.current = null; }
    setPreTip(false);
  }, [action, releaseCamera, reportScore]);

  const start = useCallback(async () => {
    if (phase === "loading" || phase === "running") return;
    setError(null);
    setScore(100);
    setRep(0);
    bestScoreRef.current = 0;
    scoreRef.current = 100;
    repCountRef.current = 0;
    lastReportAt.current = 0;
    reportedRef.current = false;
    practiceProblemsRef.current = [];
    singleFinishedRef.current = false;
    setSingleResult(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setPhase("error");
      setError(
        window.isSecureContext === false
          ? "摄像头需在 HTTPS 或 localhost 下使用"
          : "当前浏览器不支持摄像头，请使用最新版 Chrome / Edge",
      );
      return;
    }
    const token = ++runToken.current;
    setPhase("loading");
    setStatus("正在请求摄像头权限…");
    try {
      // 对齐冻结版：优先前置摄像头、理想 1280×720。低分辨率（如 640×480）
      // 会让 MediaPipe 输入帧像素只剩 1/4，半身或稍远时容易检不出人。
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "user", width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: false,
      });
      if (token !== runToken.current) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      streamRef.current = stream;
      // 暗光下尝试连续自动曝光（不强制亮度，避免部分摄像头偏色）
      const track = stream.getVideoTracks()[0];
      const caps = (track?.getCapabilities?.() ?? {}) as { exposureMode?: string[] };
      if (Array.isArray(caps.exposureMode) && caps.exposureMode.includes("continuous")) {
        track
          .applyConstraints({
            advanced: [{ exposureMode: "continuous" }],
          } as unknown as MediaTrackConstraints)
          .catch(() => undefined);
      }
      const video = videoRef.current;
      if (!video) throw new Error("摄像头组件未就绪，请稍后重试");
      video.srcObject = stream;
      await video.play().catch(() => undefined);

      setStatus("正在加载 AI 模型…首次约需数秒（约 27MB，仅加载一次）");
      await loadAIPose();
      const engine = window.AIPose;
      const canvas = canvasRef.current;
      if (!engine) throw new Error("AI 引擎加载失败，请刷新重试");
      if (!canvas) throw new Error("识别画布未就绪，请重试");
      if (token !== runToken.current) return;

      await engine.start(video, canvas, {
        action,
        onScore: (s) => {
          const v = Math.max(0, Math.min(100, Math.round(s)));
          bestScoreRef.current = Math.max(bestScoreRef.current, v);
          scoreRef.current = v;
          setScore(v);
        },
        onRep: (n, target, problems) => {
          repCountRef.current = n;
          if (Array.isArray(problems) && problems.length) {
            lastProblemsRef.current = problems;
            practiceProblemsRef.current = Array.from(new Set([...practiceProblemsRef.current, ...problems]));
          }
          setRep(n);
          if (typeof target === "number" && target > 0) setTargetRep(target);
          // 静音模式：计次时震动反馈（语音关时仍能感知到完成一次）
          if (!voiceOnRef.current && n > 0) vibrate(30);
          reportScore(actionRef.current);
          // 整套模式：做够该式目标次数 → 自动记录成绩并切到下一式（引擎换式时阈值与计次自动重置）
          if (
            routine &&
            autoAdvanceRef.current &&
            !advancingRef.current &&
            typeof target === "number" &&
            target > 0 &&
            n >= target
          ) {
            advancingRef.current = true;
            setTimeout(() => {
              advancingRef.current = false;
              const cur = moves.findIndex((m) => m.name === actionRef.current);
              if (cur >= 0 && cur < moves.length - 1) {
                const next = moves[cur + 1].name;
                setStatus(`「${actionRef.current}」完成 ${n} 次，自动进入「${next}」`);
                goMoveRef.current(cur + 1);
              } else if (cur === moves.length - 1) {
                setStatus(`「${actionRef.current}」完成，整套结束`);
                finishRoutineRef.current();
              }
            }, 1600);
          }
          // 单式模式：做够目标次数 → 停识别并弹分数 + 本次练习累计扣分点
          if (
            !routine &&
            !singleFinishedRef.current &&
            typeof target === "number" &&
            target > 0 &&
            n >= target
          ) {
            singleFinishedRef.current = true;
            finishSingleRef.current?.();
          }
        },
        onStatus: (text) => {
          if (text) setStatus(text);
        },
        onSubtitle: (t) => {
          setSubtitle(t);
          // 播报期间暂停语音识别：避免 continuous 识别压制 speechSynthesis 导致播报失声/卡死，也防止播报回音被误识别
          if (!micOnRef.current) return;
          if (t) {
            pausedForSpeechRef.current = true;
            try { recognitionRef.current?.stop?.(); } catch { /* noop */ }
          } else if (pausedForSpeechRef.current) {
            pausedForSpeechRef.current = false;
            try { recognitionRef.current?.start?.(); } catch { /* noop */ }
          }
        },
      });
      // 模型加载期间用户已点「停止」：start 内部会重新进入识别循环，这里再停一次
      if (token !== runToken.current) {
        engine.stop();
        return;
      }
      setPhase("running");
      setStatus("AI 已就绪，请全身入镜");
      engine.setVoiceEnabled?.(voiceOnRef.current);
      // 长辈模式：语速放慢、口令重复两遍（运行中切换也即时生效）
      engine.setRate?.(elderModeRef.current ? 0.85 : 1.05);
      engine.setRepeat?.(elderModeRef.current);
      // 练前提示（纯提示不拦截）：列出建议，几秒后自动消失，不影响开始练习
      if (preTipTimer.current) clearTimeout(preTipTimer.current);
      setPreTip(true);
      preTipTimer.current = setTimeout(() => setPreTip(false), 7000);
      // 自适应诊断：连续检不出人体时把引擎读数（后端/分辨率/帧数）同步到状态栏，
      // 让用户能自行判断是站太近、光线不足，还是推理后端降级了
      if (diagTimer.current) clearInterval(diagTimer.current);
      if (POSE_DEBUG) diagTimer.current = setInterval(() => {
        const d = window.AIPose?.diag?.();
        if (!d || !d.running) return;
        // 常显读数：帧数 / 检出帧数 / 最近一帧关键点数 / 后端 / 画面分辨率
        setLiveDiag(
          `帧${d.frames} · 检出${d.detOK} · 点${d.pts} · ${d.delegate} · 画面${d.video}`
        );
        if (d.frames < 45 || d.detOK > 0) return;
        const err = d.inferErr || d.handErr || d.drawErr;
        setStatus(
          err
            ? `推理异常（${d.delegate}）：${err.slice(0, 40)}`
            : `未检出人体 · 帧${d.frames} · ${d.delegate}推理 · 画面${d.video}｜请后退让头到脚都入框`
        );
      }, 2000);
    } catch (err) {
      if (token !== runToken.current) return;
      const e = err as { name?: string; message?: string };
      releaseCamera();
      window.AIPose?.stop();
      setPhase("error");
      if (e.name === "NotAllowedError" || e.name === "SecurityError") {
        setError("请允许摄像头权限后重试");
      } else if (e.name === "NotFoundError") {
        setError("未检测到摄像头，请检查设备");
      } else if (/bindAttribLocation|webgl|wasm|GL_/i.test(e.message || "")) {
        // WebGL 上下文创建失败的典型报错（wasm 内部 _glBindAttribLocation 为 undefined）
        console.error("AI 模型加载失败：", e);
        setError(
          "当前浏览器无法启用 WebGL2，AI 姿态识别依赖它。请在浏览器设置中开启「使用硬件加速」并重启浏览器；若仍失败，请用最新版 Chrome / Edge，或在 chrome://gpu 查看 WebGL2 是否被禁用。"
        );
      } else {
        setError(e.message || "开启失败，请检查设备与权限");
      }
      setStatus("未开始识别");
    }
  }, [action, phase, releaseCamera, reportScore]);

  const changeAction = (name: string) => {
    setAction(name);
    setScore(100);
    setRep(0);
    bestScoreRef.current = 0;
    scoreRef.current = 100;
    repCountRef.current = 0;
    if (phaseRef.current === "running") window.AIPose?.setAction(name);
  };

  // 单式模式：顶部目录（URL ?move=）切换时，AI 跟练区同步切到选中式子。
  // useState 只取初始值，prop 变化不会自动更新 state，必须显式同步，否则目录点了没反应。
  useEffect(() => {
    if (routine || !defaultMove) return;
    if (defaultMove === actionRef.current) return;
    changeAction(defaultMove);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [defaultMove, routine]);

  // ---- 整套模式：一次识别逐式推进，只换示范视频与该式阈值，摄像头不关 ----
  const moveIdx = moves.findIndex((m) => m.name === action);
  const moveIdxRef = useRef(moveIdx);
  moveIdxRef.current = moveIdx;

  /** 记录当前式成绩到汇总 */
  const recordResult = () => {
    const cur = actionRef.current;
    if (!cur) return;
    resultsRef.current[cur] = {
      score: bestScoreRef.current,
      reps: repCountRef.current,
    };
  };

  /** 切到第 i 式：换参考视频 + 换阈值（引擎 setAction），摄像头保持 */
  const goMove = (i: number) => {
    if (i < 0 || i >= moves.length) return;
    recordResult();
    reportScore(actionRef.current);
    changeAction(moves[i].name);
  };

  /** 整套完成：停识别并出汇总，异步触发 AI 教练纠错 */
  const finishRoutine = () => {
    recordResult();
    // 收功提示（纯提示不阻塞）：建议静站呼吸 10 秒，汇总照常立即显示，用户可随时操作
    if (voiceOnRef.current && typeof window !== "undefined" && window.speechSynthesis) {
      try {
        const u = new SpeechSynthesisUtterance("练习完成，建议静站深呼吸十秒收功");
        u.lang = "zh-CN";
        u.rate = elderModeRef.current ? 0.85 : 1.05;
        window.speechSynthesis.speak(u);
      } catch { /* 忽略播报失败 */ }
    }
    if (closingTipTimer.current) clearTimeout(closingTipTimer.current);
    setClosingTip(true);
    closingTipTimer.current = setTimeout(() => setClosingTip(false), 10000);
    stop();
    const finalResults = { ...resultsRef.current };
    setSummary(finalResults);
    setCoachAdvice(null);
    setCoachLoading(true);
    const actionScores = moves.map((m) => ({
      name: m.name,
      score: finalResults[m.name]?.score ?? 0,
      reps: finalResults[m.name]?.reps ?? 0,
    }));
    fetch("/api/practice-coach", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ actionScores }),
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.advice) setCoachAdvice(data.advice);
      })
      .catch(() => undefined)
      .finally(() => setCoachLoading(false));
  };

  /** 再练一遍：清空汇总回到第一式 */
  const restartRoutine = () => {
    resultsRef.current = {};
    setSummary(null);
    setCoachAdvice(null);
    setCoachLoading(false);
    changeAction(moves[0].name);
  };

  // 引擎 onRep 闭包是启动时创建的，走 ref 拿最新实现
  const goMoveRef = useRef(goMove);
  goMoveRef.current = goMove;
  const finishRoutineRef = useRef(finishRoutine);
  finishRoutineRef.current = finishRoutine;

  /** 关切语音播报：播前暂停识别避免 continuous 压制 speechSynthesis 导致失声，播完恢复识别 */
  const speakCare = useCallback((text: string) => {
    if (!voiceOnRef.current || typeof window === "undefined" || !window.speechSynthesis) return;
    if (micOnRef.current) {
      pausedForSpeechRef.current = true;
      try {
        recognitionRef.current?.stop?.();
      } catch {
        /* noop */
      }
    }
    try {
      const u = new SpeechSynthesisUtterance(text);
      u.lang = "zh-CN";
      u.rate = elderModeRef.current ? 0.82 : 1.0;
      u.onend = () => {
        if (micOnRef.current) {
          pausedForSpeechRef.current = false;
          try {
            recognitionRef.current?.start?.();
          } catch {
            /* noop */
          }
        }
      };
      window.speechSynthesis.cancel();
      window.speechSynthesis.speak(u);
    } catch {
      /* 忽略播报失败 */
    }
  }, []);

  /** 执行语音指令（白名单）：只联动现有 handler，不引入新控制路径；经 execRef 暴露给识别回调 */
  const execVoiceCommand = (cmd: VoiceCmd, label: string) => {
    // 单式模式下，整套专属指令（下一个动作/上一个动作/完成整套）不执行，给明确提示而非"语音指令：xxx"的假反馈
    if (!routine && ["next", "prev", "finish"].includes(cmd)) {
      setStatus(`🎙「${label}」仅整套带练可用，单式练习可点上方动作列表切换`);
      return;
    }
    setStatus(`🎙 语音指令：${label}`);
    const running = phaseRef.current === "running" || phaseRef.current === "loading";
    switch (cmd) {
      case "safety":
        if (!voiceOnRef.current) vibrate(120);
        stop();
        setStatus("⚠️ 已停止：听到您说不适，已为您停练，请休息");
        speakCare(
          "您还好吗？已经为您停下了。请先坐下休息，喝点温水。如果不适的症状持续，请一定及时就医，不要勉强继续练习。",
        );
        break;
      case "start":
        if (!running) void start();
        break;
      case "stop":
        if (running) stop();
        break;
      case "restart":
        if (routine) restartRoutine();
        else {
          setSingleResult(null);
          void start();
        }
        break;
      case "next":
        if (routine && moveIdxRef.current < moves.length - 1)
          goMove(moveIdxRef.current + 1);
        break;
      case "prev":
        if (routine && moveIdxRef.current > 0) goMove(moveIdxRef.current - 1);
        break;
      case "mute":
        setVoiceOn(false);
        window.AIPose?.setVoiceEnabled?.(false);
        break;
      case "unmute":
        setVoiceOn(true);
        window.AIPose?.setVoiceEnabled?.(true);
        break;
      case "finish":
        if (routine) finishRoutine();
        break;
      case "slow": {
        const next = Math.max(0.5, +(playbackRateRef.current - 0.25).toFixed(2));
        playbackRateRef.current = next;
        setPlaybackRate(next);
        setStatus(`🐢 示范视频放慢到 ${next} 倍速，说「快一点」可调快、「正常速度」恢复`);
        break;
      }
      case "fast": {
        const next = Math.min(1.5, +(playbackRateRef.current + 0.25).toFixed(2));
        playbackRateRef.current = next;
        setPlaybackRate(next);
        setStatus(`🐇 示范视频加快到 ${next} 倍速，说「慢一点」可调慢`);
        break;
      }
      case "normalSpeed":
        playbackRateRef.current = 1;
        setPlaybackRate(1);
        setStatus("示范视频已恢复正常速度（1 倍速）");
        break;
    }
  };
  execRef.current = execVoiceCommand;

  /** 开启/关闭语音指令识别（白名单）；识别只在本地匹配口令，不上传不写盘 */
  const toggleMic = useCallback(() => {
    if (micOnRef.current) {
      micOnRef.current = false;
      pausedForSpeechRef.current = false;
      try {
        recognitionRef.current?.stop?.();
      } catch {
        /* noop */
      }
      setMicOn(false);
      setHeard(null);
      return;
    }
    const w = window as unknown as {
      SpeechRecognition?: SpeechRecognitionCtor;
      webkitSpeechRecognition?: SpeechRecognitionCtor;
    };
    const SR = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!SR) {
      setVoiceErr("当前浏览器不支持语音识别，请用最新版 Chrome / Edge");
      return;
    }
    const rec: SpeechRecognitionLike = new SR();
    rec.lang = "zh-CN";
    rec.continuous = true;
    rec.interimResults = true;
    rec.onresult = (e: SpeechRecognitionEventLike) => {
      let interim = "";
      let final = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i];
        if (r.isFinal) final += r[0].transcript;
        else interim += r[0].transcript;
      }
      if (final || interim) setHeard(final || interim);
      if (final) {
        netFailCountRef.current = 0;
        const parsed = parseVoiceCommand(final);
        if (parsed) {
          const now = Date.now();
          if (now - lastCmdAtRef.current > 700) {
            lastCmdAtRef.current = now;
            execRef.current(parsed.cmd, parsed.label);
          }
        } else {
          // 非白名单口令：明确反馈"没识别到指令"，节流避免刷屏，让用户知道识别生效了但这不是指令
          const now = Date.now();
          if (now - lastNoMatchAtRef.current > 2500) {
            lastNoMatchAtRef.current = now;
            const snippet = final.replace(/[\s，。,.!?！？、~～…]/g, "").slice(0, 8);
            setStatus(`🎙 未识别到指令${snippet ? `「${snippet}」` : ""}，可说：${voiceHint}`);
          }
        }
      }
    };
    rec.onerror = (e: { error: string }) => {
      if (e.error === "no-speech" || e.error === "aborted") return;
      if (e.error === "not-allowed" || e.error === "service-not-allowed") {
        setVoiceErr("麦克风权限被拒绝，请在浏览器设置中允许后重试");
        micOnRef.current = false;
        setMicOn(false);
        return;
      }
      if (e.error === "network") {
        netFailCountRef.current += 1;
        if (netFailCountRef.current < 2) {
          // 网络偶发抖动：提示后不关闭，等 onend 自动重启重试；连续 2 次失败才关
          setStatus("🎙 网络不稳，正在重试…");
          return;
        }
        setVoiceErr("语音识别需要网络，当前网络不可用，请检查网络后重试");
      } else {
        setVoiceErr(`语音识别出错：${e.error}`);
      }
      micOnRef.current = false;
      setMicOn(false);
    };
    rec.onend = () => {
      // continuous 模式下部分浏览器会自动结束，开启状态下静默重启；但播报期间是主动暂停的，不自动重启（等播完由 onSubtitle 恢复）
      if (micOnRef.current && !pausedForSpeechRef.current) {
        try {
          rec.start();
        } catch {
          /* noop */
        }
      }
    };
    pausedForSpeechRef.current = false;
    netFailCountRef.current = 0;
    recognitionRef.current = rec;
    micOnRef.current = true;
    try {
      rec.start();
      setMicOn(true);
      setVoiceErr(null);
      setStatus(`🎙 语音指令已开启：说「${voiceHint}」，不适说「停下」`);
    } catch {
      micOnRef.current = false;
      setVoiceErr("启动语音识别失败，请重试");
    }
  }, []);

  /** 单式完成：停识别并弹分数 + 扣分点（扣分点为本次练习累计去重） */
  const finishSingle = () => {
    stop();
    setSingleResult({
      score: scoreRef.current,
      reps: repCountRef.current,
      problems: practiceProblemsRef.current,
    });
  };
  const finishSingleRef = useRef(finishSingle);
  finishSingleRef.current = finishSingle;

  useEffect(
    () => () => {
      runToken.current += 1;
      window.AIPose?.stop();
      streamRef.current?.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
      // 关闭语音识别
      micOnRef.current = false;
      try {
        recognitionRef.current?.stop?.();
      } catch {
        /* noop */
      }
    },
    [],
  );

  if (!current) return null;

  return (
    <Card className="overflow-hidden border-primary/20">
      <CardContent className={cn("space-y-4 pt-6", elderMode && "[&_button]:text-base")}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-brush text-xl text-ink">
            {routine ? "整套 AI 带练" : "AI 摄像头跟练"}
          </h3>
          <span className="rounded-full bg-accent px-3 py-1 text-xs text-accent-foreground">
            {routine
              ? `第 ${moveIdx + 1} / ${moves.length} 式 · 摄像头只开一次`
              : "MediaPipe 姿态识别 · 视频不上传"}
          </span>
        </div>

        <p className="rounded-md bg-muted/50 px-3 py-1.5 text-xs leading-relaxed text-muted-foreground">
          🎙 隐私说明：视频与语音均在本地处理，不上传、不写盘；语音只匹配白名单指令（{voiceHint}…），不做自由对话。感到不适说「停下」立即停止。
        </p>

        <div className="grid gap-3 md:grid-cols-[0.9fr_1.35fr]">
          {/* 示范视频 */}
          <div className="relative overflow-hidden rounded-lg border bg-black">
            <video
              ref={demoVideoRef}
              key={current.video}
              src={`/anims/${current.video}`}
              className="aspect-[4/3] h-full w-full object-cover"
              controls
              autoPlay
              muted
              loop
              playsInline
            />
            <span className="pointer-events-none absolute left-3 top-3 rounded bg-black/55 px-2 py-0.5 text-xs text-white">
              示范 · {current.name}
            </span>
            {playbackRate !== 1 && (
              <span className="pointer-events-none absolute right-3 top-3 rounded bg-amber-500/90 px-2 py-0.5 text-xs font-semibold text-white shadow">
                {playbackRate}×
              </span>
            )}
          </div>

          {/* 摄像头 + 骨架叠加 */}
          <div className="relative aspect-[4/3] overflow-hidden rounded-lg bg-black">
            <video
              ref={videoRef}
              muted
              playsInline
              className="h-full w-full -scale-x-100 object-cover"
            />
            <canvas
              ref={canvasRef}
              className="pointer-events-none absolute inset-0 h-full w-full -scale-x-100 object-cover"
            />
            {(phase === "idle" || phase === "error" || phase === "loading") && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-1 bg-black/60 px-4 text-center text-white">
                <span className="text-3xl">📷</span>
                <p className="text-sm">
                  {phase === "loading"
                    ? "正在准备 AI 引擎…"
                    : "点击下方「开启摄像头」开始跟练"}
                </p>
                <p className="text-xs text-white/60">
                  {phase === "loading"
                    ? "首次加载模型约需数秒"
                    : "画面只在本地推理，不会上传服务器"}
                </p>
              </div>
            )}
            {phase === "running" && preTip && (
              <div className="pointer-events-none absolute left-1/2 top-3 z-10 max-w-[88%] -translate-x-1/2 rounded-lg bg-amber-500/90 px-3 py-1.5 text-center text-xs font-medium text-white shadow backdrop-blur">
                💡 建议全身入镜、光线充足、环境安静；识别不准可后退调整，感到不适请随时停下
              </div>
            )}
            {phase === "running" && rep > 0 && (
              <div className="pointer-events-none absolute bottom-16 left-1/2 -translate-x-1/2 select-none text-6xl font-bold text-white/25">
                {rep}
              </div>
            )}
            <div className="absolute right-3 top-3 rounded-lg bg-black/55 px-3 py-2 text-right text-white backdrop-blur">
              <p
                className={cn(
                  "text-3xl font-bold leading-none",
                  scoreClass(score),
                )}
              >
                {score}
              </p>
              <p className="mt-1 text-xs text-white/70">
                标准度 · {rep}
                {targetRep > 0 ? `/${targetRep}` : ""} 次
              </p>
            </div>
            {subtitle && (
              <div className="pointer-events-none absolute bottom-3 left-1/2 max-w-[80%] -translate-x-1/2 rounded-lg bg-black/70 px-4 py-2 text-center text-sm text-white backdrop-blur">
                {subtitle}
              </div>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {routine ? (
            <>
              <button
                type="button"
                onClick={() => goMove(moveIdx - 1)}
                disabled={moveIdx <= 0 || phase === "loading"}
                className="rounded-lg border px-3 py-2 text-sm text-ink transition hover:border-primary disabled:opacity-40"
              >
                ← 上一式
              </button>
              <span className="min-w-28 text-center font-medium text-ink">{current.name}</span>
              {moveIdx < moves.length - 1 ? (
                <button
                  type="button"
                  onClick={() => goMove(moveIdx + 1)}
                  disabled={phase === "loading"}
                  className="rounded-lg border px-3 py-2 text-sm text-ink transition hover:border-primary disabled:opacity-40"
                >
                  练好换下一式 →
                </button>
              ) : (
                <button
                  type="button"
                  onClick={finishRoutine}
                  disabled={phase === "loading"}
                  className="rounded-lg bg-jade px-3 py-2 text-sm font-medium text-white transition hover:opacity-90 disabled:opacity-40"
                >
                  ✓ 完成整套
                </button>
              )}
            </>
          ) : (
            <select
              value={action}
              onChange={(e) => changeAction(e.target.value)}
              disabled={phase === "loading"}
              className="rounded-lg border bg-card px-3 py-2 text-sm text-ink focus:outline-none focus:ring-1 focus:ring-primary disabled:opacity-60"
            >
              {moves.map((m) => (
                <option key={m.name} value={m.name}>
                  {m.name}
                </option>
              ))}
            </select>
          )}

          {phase === "running" || phase === "loading" ? (
            <button
              type="button"
              onClick={stop}
              className="rounded-lg bg-ink px-4 py-2 text-sm font-medium text-paper transition hover:bg-ink/90"
            >
              停止跟练
            </button>
          ) : (
            <button
              type="button"
              onClick={start}
              className="rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition hover:bg-primary/90"
            >
              开启摄像头
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              const next = !voiceOn;
              setVoiceOn(next);
              window.AIPose?.setVoiceEnabled?.(next);
            }}
            className={cn(
              "rounded-lg border px-3 py-2 text-sm transition",
              voiceOn
                ? "border-jade/50 bg-jade/10 text-jade hover:bg-jade/20"
                : "border-muted-foreground/30 text-muted-foreground hover:bg-muted",
            )}
            title="远处跟练时收听动作提示"
          >
            {voiceOn ? "🔊 语音开" : "🔇 语音关"}
          </button>

          <button
            type="button"
            onClick={toggleMic}
            className={cn(
              "rounded-lg border px-3 py-2 text-sm transition",
              micOn
                ? "border-primary/50 bg-primary/10 text-primary hover:bg-primary/20"
                : "border-muted-foreground/30 text-muted-foreground hover:bg-muted",
            )}
            title={`语音指令：${voiceHint}；不适说「停下」`}
          >
            {micOn ? "🎙 聆听中" : "🎙 语音指令"}
          </button>

          <button
            type="button"
            onClick={() => {
              const next = !elderMode;
              setElderMode(next);
              window.AIPose?.setRate?.(next ? 0.85 : 1.05);
              window.AIPose?.setRepeat?.(next);
            }}
            className={cn(
              "rounded-lg border px-3 py-2 text-sm transition",
              elderMode
                ? "border-amber-500/50 bg-amber-500/10 text-amber-600 hover:bg-amber-500/20"
                : "border-muted-foreground/30 text-muted-foreground hover:bg-muted",
            )}
            title="语速放慢、口令重复两遍、按钮文字放大"
          >
            {elderMode ? "👴 长辈模式开" : "👴 长辈模式"}
          </button>

          {routine && (
            <label className="flex cursor-pointer items-center gap-1.5 text-xs text-muted-foreground">
              <input
                type="checkbox"
                checked={autoAdvance}
                onChange={(e) => setAutoAdvance(e.target.checked)}
                className="h-3.5 w-3.5 accent-primary"
              />
              做够次数自动换下一式
            </label>
          )}

          <p className="text-xs text-muted-foreground">
            {phase === "running"
              ? (POSE_DEBUG && liveDiag) || "站远一点，让全身进入画面"
              : "建议光线充足、背景简洁"}
          </p>
        </div>

        {voiceErr && (
          <p className="rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
            {voiceErr}
          </p>
        )}
        {micOn && (
          <p className="text-xs text-primary">
            🎙 听到：<span className="font-medium">{heard ?? "…"}</span>
          </p>
        )}
        <p className="text-sm text-jade">{status}</p>
        {error && (
          <p className="rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
            {error}
          </p>
        )}

        {/* 整套完成汇总 */}
        {closingTip && (
          <div className="rounded-lg border border-jade/40 bg-jade/10 px-3 py-2 text-sm text-jade">
            🧘 收功建议：练习结束，建议静站深呼吸 10 秒再查看成绩（纯提示，可随时操作）
          </div>
        )}
        {summary && (
          <div className="rounded-xl border border-jade/40 bg-jade/5 p-4">
            <p className="font-medium text-ink">🎉 整套完成 · 各式最好成绩</p>
            <div className="mt-2 grid gap-1.5 sm:grid-cols-2">
              {moves.map((m, i) => {
                const r = summary[m.name];
                return (
                  <p
                    key={m.name}
                    className="flex items-center justify-between rounded-lg bg-card px-3 py-1.5 text-xs"
                  >
                    <span>
                      {i + 1}. {m.name}
                    </span>
                    <span className="text-muted-foreground">
                      {r && r.reps > 0 ? `${r.score} 分 · ${r.reps} 次` : "跳过"}
                    </span>
                  </p>
                );
              })}
            </div>
            {(coachLoading || coachAdvice) && (
              <div className="mt-3 rounded-lg border border-primary/30 bg-primary/5 p-3">
                <p className="text-sm font-medium text-primary">🤖 AI 教练纠错建议</p>
                {coachLoading ? (
                  <p className="mt-1 text-xs text-muted-foreground">正在分析你的动作…</p>
                ) : (
                  <p className="mt-1 whitespace-pre-wrap text-xs leading-relaxed text-muted-foreground">
                    {coachAdvice}
                  </p>
                )}
              </div>
            )}
            <button
              type="button"
              onClick={restartRoutine}
              className="mt-3 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition hover:bg-primary/90"
            >
              再练一遍
            </button>
          </div>
        )}

        {/* 单式完成弹窗：分数 + 本次练习累计扣分点 */}
        {singleResult && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
            <div className="w-full max-w-sm rounded-2xl border border-jade/40 bg-card p-6 shadow-2xl">
              <p className="text-center text-lg font-semibold text-ink">练习完成</p>
              <div className="mt-4 text-center">
                <span className={`text-4xl font-bold ${scoreClass(singleResult.score)}`}>
                  {singleResult.score}
                </span>
                <span className="ml-1 text-sm text-muted-foreground">分 · {singleResult.reps} 次</span>
              </div>
              <div className="mt-4">
                <p className="text-sm font-medium text-ink">扣分点</p>
                {singleResult.problems.length > 0 ? (
                  <ul className="mt-2 space-y-1">
                    {singleResult.problems.map((p) => {
                      const isHint = p.includes("不扣分");
                      return (
                        <li
                          key={p}
                          className={
                            isHint
                              ? "rounded-lg bg-amber-100 px-3 py-1.5 text-sm text-amber-800"
                              : "rounded-lg bg-destructive/10 px-3 py-1.5 text-sm text-destructive"
                          }
                        >
                          · {p}
                        </li>
                      );
                    })}
                  </ul>
                ) : (
                  <p className="mt-2 rounded-lg bg-jade/10 px-3 py-1.5 text-sm text-jade">
                    动作标准，无扣分
                  </p>
                )}
              </div>
              <div className="mt-6 flex gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setSingleResult(null);
                    start();
                  }}
                  className="flex-1 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition hover:bg-primary/90"
                >
                  再练一遍
                </button>
                <button
                  type="button"
                  onClick={() => setSingleResult(null)}
                  className="flex-1 rounded-lg border border-input bg-background px-4 py-2 text-sm font-medium text-foreground transition hover:bg-accent"
                >
                  关闭
                </button>
              </div>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

const LazyAiPractice = dynamic(
  () => import("@/components/ai-practice").then((mod) => mod.AiPracticeCore),
  {
    ssr: false,
    loading: () => (
      <div className="rounded-xl border border-dashed border-primary/30 bg-primary/5 p-8 text-center text-sm text-muted-foreground">
        正在加载 AI 跟练组件…
      </div>
    ),
  },
);

/** AI 跟练入口：未点击时只显示入口卡片，点击后才挂载核心组件 */
export default function AiPracticeSection({
  moves,
  defaultMove,
  initiallyOpen = false,
  routine = false,
}: AiPracticeProps & { initiallyOpen?: boolean }) {
  const [open, setOpen] = useState(initiallyOpen);

  if (!moves.length) return null;

  if (!open) {
    return (
      <Card className="border-dashed border-primary/40 bg-primary/5">
        <CardContent className="flex flex-col items-center gap-4 p-6 text-center sm:flex-row sm:justify-between sm:text-left">
          <div>
            <h3 className="font-brush text-xl text-ink">
              {routine ? "🧘 整套 AI 带练" : "🤖 AI 摄像头跟练"}
            </h3>
            <p className="mt-1 text-sm text-muted-foreground">
              {routine
                ? "摄像头只开一次，十式逐式推进，自动换示范视频与评分标准 · 视频不上传"
                : "打开摄像头，MediaPipe 实时评估动作标准度 · 视频不上传 · 按需加载"}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setOpen(true)}
            className="shrink-0 rounded-lg bg-primary px-5 py-2.5 text-sm font-medium text-primary-foreground transition hover:bg-primary/90"
          >
            {routine ? "开始整套带练" : "开始 AI 跟练"}
          </button>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-2">
      <div className="flex justify-end">
        <button
          type="button"
          onClick={() => setOpen(false)}
          className="text-xs text-muted-foreground transition hover:text-ink"
        >
          {routine ? "收起整套带练" : "收起 AI 跟练"}
        </button>
      </div>
      <LazyAiPractice moves={moves} defaultMove={defaultMove} routine={routine} />
    </div>
  );
}

/** 动作示范视频（带「播放示范」按钮） */
export function PracticeVideo({ src, name }: { src: string; name: string }) {
  const ref = useRef<HTMLVideoElement>(null);
  const play = () => {
    const video = ref.current;
    if (!video) return;
    video.currentTime = 0;
    void video.play().catch(() => undefined);
  };
  return (
    <div className="relative overflow-hidden rounded-xl border bg-black">
      <video
        ref={ref}
        src={src}
        className="aspect-video w-full object-contain"
        controls
        autoPlay
        muted
        loop
        playsInline
      />
      <span className="pointer-events-none absolute left-3 top-3 rounded bg-black/55 px-2 py-1 text-xs text-white">
        {name}
      </span>
      <button
        type="button"
        onClick={play}
        className="absolute right-3 top-3 rounded-lg bg-primary/90 px-3 py-1.5 text-xs font-medium text-primary-foreground backdrop-blur transition hover:bg-primary"
      >
        ▶ 播放示范
      </button>
    </div>
  );
}
