// 占位空模块：浏览器端不需要 onnxruntime-node（Node 原生 C++ 模块），
// 由 next.config.mjs 的 resolve.alias 把它重定向到这里，避免 webpack
// 把它打进前端 chunk 并在运行时抛 "Cannot find module 'onnxruntime-node'"。
export default {};
