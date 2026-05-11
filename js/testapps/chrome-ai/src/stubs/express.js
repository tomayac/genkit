// Browser stub for express — genkit's reflection server imports it but
// never starts in the browser (isDevEnv() is false with process.env = {}).
const noop = () => {};
const app = () => {
  const r = { use: noop, get: noop, post: noop, listen: noop, set: noop };
  r.use = () => r; r.get = () => r; r.post = () => r;
  return r;
};
app.json = () => noop;
app.urlencoded = () => noop;
app.static = () => noop;
app.Router = () => ({ use: noop, get: noop, post: noop });
export default app;
