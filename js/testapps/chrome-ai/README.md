# Genkit Chrome AI Sample

A browser-based chat demo for the [`@genkit-ai/chrome-ai`](../../plugins/chrome-ai/) plugin. It exercises every feature the plugin exposes: streaming generation, multi-turn history, system prompts, download-progress reporting, response constraints (JSON Schema / RegExp), and context-window token stats.

## Prerequisites

Chrome 138+ with the **Prompt API** enabled. Check your current status:

```js
await LanguageModel.availability() // should return "available" or "downloadable"
```

If it returns `"unavailable"`, follow the [Chrome Built-in AI setup guide](https://developer.chrome.com/docs/ai/built-in).

## Running

```bash
pnpm install
pnpm dev
```

Then open <http://localhost:5173> **in Chrome**.

## Notes

- `temperature` and `topK` controls are disabled unless `LanguageModel.params()` succeeds (requires a Chrome Extension context or the Sampling Parameters origin trial).
- System prompt and language settings take effect only when a new session starts — use **Reset session** after changing them mid-conversation.
- This demo calls `window.LanguageModel` directly (the same calls the `@genkit-ai/chrome-ai` plugin makes internally). To use the plugin through a genkit flow, see the plugin's README.
