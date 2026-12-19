/**
 * RAG 检索层（服务端，纯向量比对，不加载任何模型）
 * - 加载预构建的 public/knowledge/rag-index.json（182 条中医养生知识，512 维）
 * - 接收前端传来的 query 向量，做 cosine 相似度 top-k 召回
 * - 提供关键词降级检索（前端算向量失败时兜底）
 *
 * 设计要点：服务器只做内存向量比对（<1ms），不推理模型 → 2核2G 无压力。
 */
import ragIndex from "@/../public/knowledge/rag-index.json";

export interface RagDoc {
  id: number;
  source: string;
  category: string;
  text: string;
  vector: number[];
}

interface RagIndexFile {
  model: string;
  dim: number;
  count: number;
  docs: RagDoc[];
}

const index = ragIndex as unknown as RagIndexFile;
const docVecs = index.docs.map((d) => d.vector);

export const RAG_MODEL = index.model;
export const RAG_DIM = index.dim;
export const RAG_COUNT = index.count;

/** cosine 相似度（向量已 normalize 时等价于点积） */
export function cosineSim(a: number[], b: number[]): number {
  let dot = 0;
  let na = 0;
  let nb = 0;
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  return na > 0 && nb > 0 ? dot / (Math.sqrt(na) * Math.sqrt(nb)) : 0;
}

export interface RagHit {
  id: number;
  source: string;
  category: string;
  text: string;
  score: number;
}

/** 语义检索：用 query 向量召回 top-k */
export function searchByVector(queryVec: number[] | null | undefined, topK = 4): RagHit[] {
  if (!queryVec || !queryVec.length) return [];
  const scored = index.docs.map((d, i) => ({
    id: d.id,
    source: d.source,
    category: d.category,
    text: d.text,
    score: cosineSim(queryVec, docVecs[i]),
  }));
  scored.sort((a, b) => b.score - a.score);
  // 过滤过低的相关度（语义无关），但至少保留 1 条避免空
  const filtered = scored.filter((s) => s.score >= 0.3);
  return (filtered.length ? filtered : scored).slice(0, topK);
}

/** 降级检索：关键词匹配（前端算向量失败时兜底） */
export function searchByKeyword(query: string, topK = 4): RagHit[] {
  const q = String(query ?? "").trim();
  if (!q) return [];
  const tokens = q.split(/[\s，。？、,.!?；:：]+/).filter((t) => t.length >= 2);
  const scored = index.docs.map((d) => {
    let score = 0;
    for (const t of tokens) if (d.text.includes(t)) score += 1;
    if (d.source.includes(q.slice(0, 4))) score += 2;
    return { id: d.id, source: d.source, category: d.category, text: d.text, score };
  });
  scored.sort((a, b) => b.score - a.score);
  return scored.filter((s) => s.score > 0).slice(0, topK);
}

/** 把召回结果格式化为注入 system prompt 的参考资料文本 */
export function formatRagContext(hits: RagHit[]): string {
  if (!hits.length) return "";
  const lines = hits.map(
    (h, i) => `${i + 1}.〔来源：${h.source}〕${h.text.slice(0, 220)}`,
  );
  return `【检索到的养生知识库参考资料（仅作科普参考，非诊断依据；回答涉及其中内容时请标注来源）】\n${lines.join("\n")}`;
}
