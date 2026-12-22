"use client";

/**
 * 浏览器原生 Web Speech API 封装（纯前端，零 API 成本）
 * - useVoiceInput：语音识别（SpeechRecognition）→ 文本填入输入框
 * - useSpeech：语音合成（speechSynthesis）→ 播报 AI 回答
 * 优雅降级：不支持的浏览器 supported=false，调用方隐藏按钮即可。
 * 隐私：语音识别由浏览器自身服务处理（Chrome 走 Google 语音服务），
 *       文本不上传至本平台服务器；播报完全本地。
 */
import { useCallback, useEffect, useRef, useState } from "react";

/* eslint-disable @typescript-eslint/no-explicit-any */
type AnyRecognition = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  start(): void;
  stop(): void;
  abort(): void;
  onresult: ((e: any) => void) | null;
  onerror: ((e: any) => void) | null;
  onend: (() => void) | null;
};

function getRecognitionCtor(): (new () => AnyRecognition) | null {
  if (typeof window === "undefined") return null;
  const w = window as any;
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
}

/** 语音输入：识别结束回调把文本交回调用方 */
export function useVoiceInput(onFinalText: (text: string) => void) {
  const [supported, setSupported] = useState(false);
  const [listening, setListening] = useState(false);
  // 实时音量 0~1，用于驱动录音中的音波动画（让用户看到"正在听"）
  const [volume, setVolume] = useState(0);
  const recRef = useRef<AnyRecognition | null>(null);
  // 用 ref 持有最新回调，避免重建 recognition
  const onFinalRef = useRef(onFinalText);
  onFinalRef.current = onFinalText;
  // 音量采集：麦克风流 / AudioContext / rAF 句柄
  const meterRef = useRef<{
    stream: MediaStream | null;
    ctx: AudioContext | null;
    raf: number | null;
  }>({ stream: null, ctx: null, raf: null });

  useEffect(() => {
    setSupported(!!getRecognitionCtor());
  }, []);

  /** 停止音量采集并释放麦克风（不影响 SpeechRecognition） */
  const stopMeter = useCallback(() => {
    const m = meterRef.current;
    if (m.raf !== null) {
      cancelAnimationFrame(m.raf);
      m.raf = null;
    }
    if (m.stream) {
      m.stream.getTracks().forEach((t) => t.stop());
      m.stream = null;
    }
    if (m.ctx) {
      m.ctx.close().catch(() => {});
      m.ctx = null;
    }
    setVolume(0);
  }, []);

  /** 启动音量采集：并行 getUserMedia + AnalyserNode，计算 RMS 归一化到 0~1 */
  const startMeter = useCallback(() => {
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) return;
    navigator.mediaDevices
      .getUserMedia({ audio: true })
      .then((stream) => {
        const Ctx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!Ctx) return;
        const ctx = new Ctx();
        if (ctx.state === "suspended") ctx.resume().catch(() => {});
        const source = ctx.createMediaStreamSource(stream);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 256;
        source.connect(analyser);
        const m = meterRef.current;
        m.stream = stream;
        m.ctx = ctx;
        const buf = new Uint8Array(analyser.fftSize);
        let last = 0;
        const loop = (t: number) => {
          analyser.getByteTimeDomainData(buf);
          let sum = 0;
          for (let i = 0; i < buf.length; i++) {
            const v = (buf[i] - 128) / 128;
            sum += v * v;
          }
          let rms = Math.sqrt(sum / buf.length);
          if (rms < 0.015) rms = 0; // 静音阈值：低于底噪则归零，避免无声时抖动
          const vol = Math.min(1, rms * 3.5);
          // 节流到 ~11fps，够用且不造成渲染压力
          if (t - last > 90) {
            last = t;
            setVolume(vol);
          }
          m.raf = requestAnimationFrame(loop);
        };
        m.raf = requestAnimationFrame(loop);
      })
      .catch(() => {
        // 拿不到麦克风（权限/与识别冲突）：降级为无音量，不影响识别本身
        setVolume(0);
      });
  }, []);

  const start = useCallback(() => {
    const Ctor = getRecognitionCtor();
    if (!Ctor) return;
    // 先停掉可能正在进行的实例
    try {
      recRef.current?.stop();
    } catch {
      /* noop */
    }
    stopMeter();
    const rec = new Ctor();
    rec.lang = "zh-CN";
    rec.continuous = false;
    rec.interimResults = false;
    rec.onresult = (e: any) => {
      const transcript = e.results?.[0]?.[0]?.transcript ?? "";
      if (transcript) onFinalRef.current(transcript.trim());
    };
    rec.onend = () => {
      setListening(false);
      stopMeter();
    };
    rec.onerror = () => {
      setListening(false);
      stopMeter();
    };
    recRef.current = rec;
    try {
      rec.start();
      setListening(true);
      startMeter();
    } catch {
      /* 已在运行 */
    }
  }, [startMeter, stopMeter]);

  const stop = useCallback(() => {
    try {
      recRef.current?.stop();
    } catch {
      /* noop */
    }
    setListening(false);
    stopMeter();
  }, [stopMeter]);

  // 卸载时清理
  useEffect(
    () => () => {
      try {
        recRef.current?.abort();
      } catch {
        /* noop */
      }
      stopMeter();
    },
    [stopMeter],
  );

  return { supported, listening, volume, start, stop };
}

/** 语音播报：speak(text) / cancel() */
export function useSpeech() {
  const supported = typeof window !== "undefined" && "speechSynthesis" in window;
  const [speaking, setSpeaking] = useState(false);

  const speak = useCallback(
    (text: string) => {
      if (!supported || !text) return;
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(text);
      utter.lang = "zh-CN";
      utter.rate = 1;
      utter.pitch = 1;
      utter.onend = () => setSpeaking(false);
      utter.onerror = () => setSpeaking(false);
      setSpeaking(true);
      window.speechSynthesis.speak(utter);
    },
    [supported],
  );

  const cancel = useCallback(() => {
    if (supported) window.speechSynthesis.cancel();
    setSpeaking(false);
  }, [supported]);

  useEffect(
    () => () => {
      if (supported) window.speechSynthesis.cancel();
    },
    [supported],
  );

  return { supported, speaking, speak, cancel };
}

/** 从 UIMessage 提取纯文本（拼接所有 text 类型 part），用于播报 */
export function extractMessageText(message: { parts?: Array<{ type?: string; text?: string }> }): string {
  const parts = message.parts ?? [];
  return parts
    .filter((p) => p.type === "text" && typeof p.text === "string")
    .map((p) => p.text ?? "")
    .join("")
    .trim();
}
