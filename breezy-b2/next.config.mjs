/** @type {import('next').NextConfig} */
const nextConfig = {
  output: "standalone",
  // @xenova/transformers 是 ESM 包，需转译才能打入客户端 bundle（RAG 浏览器端向量化）
  transpilePackages: ["@xenova/transformers"],
  webpack: (config, { webpack }) => {
    // 浏览器端只用 onnxruntime-web (WASM)；忽略原生的 onnxruntime-node，
    // 否则 webpack 会尝试解析其 .node 二进制导致构建失败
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
