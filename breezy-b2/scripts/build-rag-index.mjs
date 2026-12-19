/**
 * RAG 向量索引构建脚本（离线，跑一次生成 public/knowledge/rag-index.json）
 * 把知识库 9 个 JSON 的核心科普条目转成语义文本片段 → 本地 bge-small-zh-v1.5 (WASM) 向量化 → 持久化
 * 用法：node scripts/build-rag-index.mjs
 *
 * 免 API Key：用 @xenova/transformers 在本地推理，模型从 hf-mirror.com 下载并缓存。
 * 产物 rag-index.json 提交到 git，线上由服务端加载（仅做向量比对，不跑模型）。
 */
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { pipeline, env } from "@xenova/transformers";

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, "..");
const KB_DIR = join(ROOT, "public", "knowledge");
const OUT = join(KB_DIR, "rag-index.json");
const MODEL = "Xenova/bge-small-zh-v1.5";
const BATCH = 8; // WASM 单批推理条数（避免内存峰值过高）

// 模型与 WASM 配置（与浏览器端保持一致，确保向量同分布）
env.remoteHost = "https://hf-mirror.com";
env.allowLocalModels = false;
env.useBrowserCache = false;
env.backends.onnx.wasm.wasmPaths =
  "file:///" + process.cwd().replace(/\\/g, "/") + "/node_modules/onnxruntime-web/dist/";
env.backends.onnx.wasm.numThreads = 1;
env.backends.onnx.wasm.proxy = false;

/* ---------- 文本片段提取：每条知识 → 一个语义丰富的 doc ---------- */
function buildDocs() {
  const docs = [];
  const read = (f) => JSON.parse(readFileSync(join(KB_DIR, f), "utf8"));
  const push = (source, category, text) =>
    docs.push({ id: docs.length + 1, source, category, text: text.replace(/\s+/g, " ").trim() });

  for (const a of read("acupoints.json")) {
    push(
      `知识库·穴位·${a.name}`, "穴位",
      `【穴位】${a.name}（${a.meridian ?? ""}）。功效：${a.effect ?? ""}。${a.indications ? `主治/改善：${a.indications}。` : ""}${a.method ? `按揉手法：${a.method}。` : ""}`,
    );
  }
  const cs = read("constitution_symptoms.json");
  for (const s of cs.symptoms ?? []) {
    push(
      `知识库·症状·${s.name}`, "症状",
      `【症状】${s.name}。表现：${s.manifestation ?? ""}。可能相关：${s.causes ?? ""}。${s.syndromes ? `中医认识：${s.syndromes}。` : ""}调理建议：${s.care_guide ?? ""}。${s.seek_doctor ? `就医红线：${s.seek_doctor}。` : ""}`,
    );
  }
  if (cs.constitutions?.[0]) {
    push(`知识库·体质`, "体质", `【体质调理】${JSON.stringify(cs.constitutions[0]).replace(/[{}"]/g, " ")}`);
  }
  for (const f of read("formulas.json")) {
    push(
      `知识库·方剂·${f.name}`, "方剂",
      `【方剂】${f.name}（${f.source ?? ""}）。功效：${f.effect ?? ""}。${f.syndrome ? `适用：${f.syndrome}。` : ""}${f.note ? `说明：${f.note}。` : ""}${f.caution ? `禁忌：${f.caution}。` : ""}`,
    );
  }
  for (const m of read("medicines.json")) {
    push(
      `知识库·中成药·${m.name}`, "中成药",
      `【中成药】${m.name}。功效：${m.effect ?? ""}。${m.syndrome ? `适用：${m.syndrome}。` : ""}${m.caution ? `禁忌：${m.caution}。` : ""}${m.interaction ? `相互作用：${m.interaction}。` : ""}`,
    );
  }
  const diet = read("diet.json");
  for (const fb of diet.footbaths ?? []) {
    push(
      `知识库·泡脚方·${fb.name}`, "泡脚方",
      `【泡脚方】${fb.name}。功效：${fb.effect ?? ""}。${fb.keywords ? `适用情况：${Array.isArray(fb.keywords) ? fb.keywords.join("、") : fb.keywords}。` : ""}${fb.contraindication ? `禁忌：${fb.contraindication}。` : ""}`,
    );
  }
  const dietTypeMap = { teas: "茶饮", porridges: "粥品", dishes: "食疗菜", soups: "汤品" };
  for (const [key, label] of Object.entries(dietTypeMap)) {
    for (const d of diet[key] ?? []) {
      push(
        `知识库·食疗·${d.name}`, "食疗",
        `【${label}】${d.name}。功效：${d.effect ?? ""}。${d.suitable ? `适合：${d.suitable}。` : ""}${d.contraindication ? `禁忌：${d.contraindication}。` : ""}`,
      );
    }
  }
  const pr = read("practices.json");
  for (const m of pr.baduanjin ?? []) {
    push(
      `知识库·功法·${m.name}`, "功法",
      `【八段锦】${m.name}。${m.effect ? `功效：${m.effect}。` : ""}${m.steps ? `要领：${m.steps}。` : ""}${m.mistakes ? `易错：${m.mistakes}。` : ""}`,
    );
  }
  if (pr.breathing_478) {
    push(`知识库·呼吸法·478呼吸法`, "功法", `【478呼吸法】${JSON.stringify(pr.breathing_478).replace(/[{}"]/g, " ")}`);
  }
  for (const h of read("herbs.json")) {
    push(
      `知识库·中药·${h.name}`, "中药",
      `【中药】${h.name}。功效：${h.effect ?? ""}。${h.nature ? `性味归经：${h.nature}。` : ""}${h.desc ? `应用：${h.desc}。` : ""}${h.usage ? `用法：${h.usage}。` : ""}`,
    );
  }
  const fl = read("food-lib.json");
  for (const [name, v] of Object.entries(fl)) {
    push(
      `知识库·食材·${name}`, "食材",
      `【食材】${name}。${v.tag ? `标签：${v.tag}。` : ""}${v.desc ? `说明：${v.desc}。` : ""}${v.tip ? `提示：${v.tip}。` : ""}`,
    );
  }
  const tf = read("term-foods.json");
  for (const [term, v] of Object.entries(tf)) {
    const foods = (v.foods ?? []).map((f) => `${f.name}（${f.tag ?? ""}：${f.effect ?? ""}）`).join("、");
    push(
      `知识库·节气·${term}`, "节气",
      `【节气养生·${term}】主题：${v.theme ?? ""}。原则：${v.principle ?? ""}。推荐食材：${foods}。`,
    );
  }
  return docs;
}

/* ---------- 把 Transformers.js 输出 Tensor 转成向量数组 ---------- */
function toVecs(out) {
  const dims = out.dims, data = out.data;
  if (dims.length === 3) {
    const [b, s, h] = dims;
    return Array.from({ length: b }, (_, i) => Array.from(data.slice(i * s * h, i * s * h + h)));
  }
  const [b, h] = dims;
  return Array.from({ length: b }, (_, i) => Array.from(data.slice(i * h, (i + 1) * h)));
}

async function main() {
  const docs = buildDocs();
  console.log(`共提取 ${docs.length} 条知识片段，加载模型 ${MODEL} ...`);
  const extractor = await pipeline("feature-extraction", MODEL, { quantized: true });

  const vectors = [];
  for (let i = 0; i < docs.length; i += BATCH) {
    const batch = docs.slice(i, i + BATCH).map((d) => d.text); // passage 不加 query 前缀
    const out = await extractor(batch, { pooling: "cls", normalize: true });
    vectors.push(...toVecs(out));
    process.stdout.write(`  进度 ${Math.min(i + BATCH, docs.length)}/${docs.length}\r`);
  }
  process.stdout.write("\n");

  if (vectors.length !== docs.length) throw new Error(`向量数(${vectors.length})≠文档数(${docs.length})`);
  const index = {
    model: MODEL,
    dim: vectors[0].length,
    builtAt: new Date().toISOString(),
    count: docs.length,
    docs: docs.map((d, i) => ({ ...d, vector: vectors[i] })),
  };
  writeFileSync(OUT, JSON.stringify(index));
  console.log(`✓ 索引已写入 ${OUT}（dim=${index.dim}, count=${index.count}）`);
}

main().catch((e) => { console.error("构建失败:", e); process.exit(1); });
