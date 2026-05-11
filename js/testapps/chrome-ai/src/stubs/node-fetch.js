// Browser stub for node-fetch — the browser's native fetch() is used instead.
// genkit imports node-fetch for server-side HTTP but never calls it during
// browser-side ai.generate() or flow execution.
export default globalThis.fetch?.bind(globalThis) ?? (() => { throw new Error('fetch not available'); });
export const Headers = globalThis.Headers;
export const Request = globalThis.Request;
export const Response = globalThis.Response;
