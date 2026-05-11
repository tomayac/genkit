// Browser stub for node:perf_hooks.
// performance-browserify exports the performance object as CJS default, so
// `import { performance } from 'node:perf_hooks'` resolves to undefined.
// Re-export the browser global explicitly as a named export.
export const performance = globalThis.performance;
export const PerformanceObserver = globalThis.PerformanceObserver;
export default globalThis.performance;
