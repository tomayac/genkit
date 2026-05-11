// Browser stub for fs/promises — genkit's reflection server imports it but
// never calls it during browser-side ai.generate() or flow execution.
export const readFile = () => Promise.reject(new Error('fs not available in browser'));
export const writeFile = () => Promise.reject(new Error('fs not available in browser'));
export const readdir = () => Promise.reject(new Error('fs not available in browser'));
export const access = () => Promise.reject(new Error('fs not available in browser'));
export const stat = () => Promise.reject(new Error('fs not available in browser'));
export default {};
