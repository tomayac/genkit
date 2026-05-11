// Browser stub for node:async_hooks.
// AsyncLocalStorage using a synchronous store stack — sufficient for
// OpenTelemetry context propagation in sequential async flows like genkit's.
export class AsyncLocalStorage {
  constructor() {
    this._store = undefined;
  }
  getStore() {
    return this._store;
  }
  run(store, callback, ...args) {
    const prev = this._store;
    this._store = store;
    try {
      return callback(...args);
    } finally {
      this._store = prev;
    }
  }
  enterWith(store) {
    this._store = store;
  }
  disable() {}
}

export class AsyncResource {
  runInAsyncScope(fn, thisArg, ...args) {
    return fn.apply(thisArg, args);
  }
  static bind(fn) { return fn; }
  bind(fn) { return fn; }
  emitDestroy() { return this; }
  asyncId() { return 0; }
  triggerAsyncId() { return 0; }
}

export function createHook() { return { enable: () => {}, disable: () => {} }; }
export function executionAsyncId() { return 0; }
export function triggerAsyncId() { return 0; }

export default { AsyncLocalStorage, AsyncResource, createHook, executionAsyncId, triggerAsyncId };
