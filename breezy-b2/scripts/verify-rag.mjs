/** 验证 RAG 检索质量：真实索引 + 几个典型 query 的 top-5 召回 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { pipeline, env } from "@xenova/transformers";

const __dirname = dirname(fileURLToPath(import.meta.url));
const index = JSON.parse(readFileSync(join(__dirname, "..", "public", "knowledge", "rag-index.json"), "utf8"));

env.remoteHost = "https://hf-mirror.com";
env.allowLocalModels = false;
env.useBrowserCache = false;
env.backends.onnx.wasm.wasmPaths =
  "file:///" + process.cwd().replace(/\\/g, "/") + "/node_modules/onnxruntime-web/dist/";
env.backends.onnx.wasm.numThreads = 1;
env.backends.onnx.wasm.proxy = false;

const QUERY_PREFIX = "为这个句子生成表示以用于检索相关文章：";
const extractor = await pipeline("feature-extraction", "Xenova/bge-small-zh-v1.5", { quantized: true });

function cosine(a, b) {
  let dot = 0, na = 0, nb = 0;
  for (let i = 0; i < a.length; i++) { dot += a[i] * b[i]; na += a[i] * a[i]; nb += b[i] * b[i]; }
  return dot / (Math.sqrt(na) * Math.sqrt(nb));
}

const queries = [
  "最近总胸闷、爱叹气，怎么调理？",
  "晚上睡不着怎么办？",
  "今天吃什么比较养肝？",
  "有点头晕、眼睛干涩",
  "脾胃虚弱、消化不好吃什么？",
];

for (const q of queries) {
  const out = await extractor([QUERY_PREFIX + q], { pooling: "cls", normalize: true });
  const qv = Array.from(out.data).slice(0, index.dim);
  const scored = index.docs
    .map((d) => ({ source: d.source, score: cosine(qv, d.vector) }))
    .sort((a, b) => b.score - a.score)
    .slice(0, 5);
  console.log(`\nQ: ${q}`);
  scored.forEach((s) => console.log(`  ${(s.score * 100).toFixed(1)}%  ${s.source}`));
}
