/**
 * 自动 patch @xenova/transformers：去掉浏览器端不需要的 onnxruntime-node import。
 *
 * 背景：@xenova/transformers 的 src/backends/onnx.js 顶部静态 import 了 onnxruntime-node
 * （Node 原生 C++ 模块）。在 Next.js 客户端编译时，webpack 会把它打进前端 chunk 并在运行时
 * 抛 "Cannot find module 'onnxruntime-node'"，导致整个 transformers 模块加载失败、浏览器端
 * 向量计算走降级（关键词检索）。
 *
 * 浏览器端环境检测走 onnxruntime-web (WASM) 分支，ONNX_NODE 不会被使用，因此安全地替换为空对象。
 *
 * 此脚本在 prebuild 时运行，确保 npm install 覆盖 node_modules 后重新 build 也能自动修复。
 */
import { readFileSync, writeFileSync, existsSync } from "fs";
import { fileURLToPath } from "url";
import path from "path";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const target = path.resolve(
  __dirname,
  "../node_modules/@xenova/transformers/src/backends/onnx.js",
);

const PATCH_MARK = "[breezy-patch]";
const FROM = "import * as ONNX_NODE from 'onnxruntime-node';";
const TO =
  "const ONNX_NODE = {}; // [breezy-patch] browser uses onnxruntime-web, drop native onnxruntime-node";

if (!existsSync(target)) {
  console.warn("[patch-transformers] onnx.js not found, skip (dependency not installed?)");
  process.exit(0);
}

const src = readFileSync(target, "utf-8");

if (src.includes(PATCH_MARK)) {
  console.log("[patch-transformers] already patched, skip");
  process.exit(0);
}

if (!src.includes(FROM)) {
  console.warn(
    "[patch-transformers] target import line not found — transformers version may have changed; skip",
  );
  process.exit(0);
}

writeFileSync(target, src.replace(FROM, TO), "utf-8");
console.log("[patch-transformers] patched onnx.js: removed onnxruntime-node import");
