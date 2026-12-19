/**
 * 客户端 RAG：在浏览器端用 Transformers.js (WASM) 计算用户提问的向量
 * - 懒加载 @xenova/transformers（不进首屏 bundle，不影响其他页面）
 * - 模型从 hf-mirror.com 下载并缓存到 IndexedDB，首次约 30MB
 * - 失败时返回 null，由后端降级为关键词检索，保证对话不中断
 *
 * 对应构建索引用的模型 Xenova/bge-small-zh-v1.5，query 需加 bge 官方前缀。
 */

// eslint-disable-next-line @typescript-eslint/no-explicit-any
let extractorPromise: Promise<any> | null = null;

const MODEL_ID = "Xenova/bge-small-zh-v1.5";
/** bge 系列要求：query 必须加此前缀，文档（passage）不加 */
const QUERY_PREFIX = "为这个句子生成表示以用于检索相关文章：";

async function getExtractor() {
  if (!extractorPromise) {
    extractorPromise = (async () => {
      const { pipeline, env } = await import("@xenova/transformers");
      // 模型从国内镜像下载并缓存到浏览器 IndexedDB（首次约 30MB）
      env.remoteHost = "https://hf-mirror.com";
      env.allowLocalModels = false;
      // WASM 运行时从本站加载（已随部署放到 public/onnx-wasm/），不依赖外部 CDN
      env.backends.onnx.wasm.wasmPaths = "/onnx-wasm/";
      // 单线程：普通页面无 COOP/COEP 头时不支持 SharedArrayBuffer，单线程最稳
      env.backends.onnx.wasm.numThreads = 1;
      env.backends.onnx.wasm.proxy = false;
      return pipeline("feature-extraction", MODEL_ID, { quantized: true });
    })();
  }
  return extractorPromise;
}

/** 把输出 Tensor 转成单条向量（query 单条输入，取前 h 维即首个样本的向量） */
function toVector(out: { dims: number[]; data: ArrayLike<number> }): number[] {
  const h = out.dims[out.dims.length - 1];
  return Array.from(out.data).slice(0, h);
}

/** 计算 query 向量；失败返回 null（后端会降级关键词检索） */
export async function embedQuery(text: string): Promise<number[] | null> {
  const t = String(text ?? "").trim();
  if (!t) return null;
  try {
    const extractor = await getExtractor();
    const out = await extractor([QUERY_PREFIX + t], { pooling: "cls", normalize: true });
    return toVector(out);
  } catch (e) {
    console.warn("[rag-client] embed failed:", e);
    return null;
  }
}

export const RAG_CLIENT_MODEL = MODEL_ID;

/** 后台预热模型（组件挂载时调用，不阻塞 UI；首次发消息前模型已就绪） */
export function warmupModel(): void {
  void getExtractor().catch(() => {});
}
