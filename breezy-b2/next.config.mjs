import path from "path";
import { fileURLToPath } from "url";
const __dirname = path.dirname(fileURLToPath(import.meta.url));

/** @type {import('next').NextConfig} */
const nextConfig = {
  output: "standalone",
  // @xenova/transformers 是 ESM 包，需转译才能打入客户端 bundle（RAG 浏览器端向量化）
  transpilePackages: ["@xenova/transformers"],
  webpack: (config, { webpack, isServer }) => {
    // 浏览器端只用 onnxruntime-web (WASM)；把原生的 onnxruntime-node 重定向到空模块，
    // 否则 webpack 会把它打进前端 chunk 并在运行时抛 "Cannot find module"
    config.resolve.alias = {
      ...config.resolve.alias,
      "onnxruntime-node": path.resolve(__dirname, "src/lib/empty.js"),
    };
    config.plugins.push(new webpack.IgnorePlugin({ resourceRegExp: /^onnxruntime-node$/ }));
    // 浏览器端不需要这些 Node 内置模块
    config.resolve.fallback = {
      ...config.resolve.fallback,
      fs: false,
      path: false,
      crypto: false,
      "node:fs": false,
      "node:path": false,
      "node:crypto": false,
    };
    return config;
  },
};

export default nextConfig;
