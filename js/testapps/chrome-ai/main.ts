// Copyright 2025 Google LLC
//
// Licensed under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License.
// You may obtain a copy of the License at
//
//     http://www.apache.org/licenses/LICENSE-2.0
//
// Unless required by applicable law or agreed to in writing, software
// distributed under the License is distributed on an "AS IS" BASIS,
// WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
// See the License for the specific language governing permissions and
// limitations under the License.

import { chromeAI } from '@genkit-ai/chrome-ai';
import { genkit } from 'genkit';
import { marked } from 'marked';

// ── Genkit setup ──────────────────────────────────────────────────────────────
// Swap chromeAI() for googleAI(), ollama(), vertexAI(), etc. and everything
// below works unchanged — that's the point.

const ai = genkit({
  plugins: [chromeAI()],
  model: chromeAI.model(),
  promptDir: null, // no filesystem prompt scanning in the browser
});

// ── DOM references ────────────────────────────────────────────────────────────

const outputDiv = document.querySelector('#chat-container') as HTMLDivElement;
const promptInput = document.querySelector('#prompt') as HTMLTextAreaElement;
const generateBtn = document.querySelector('#generate') as HTMLButtonElement;
const resetBtn = document.querySelector('#reset') as HTMLButtonElement;
const systemPromptInput = document.querySelector('#system-prompt') as HTMLTextAreaElement;
const tokenText = document.querySelector('#token-text') as HTMLSpanElement;
const tokenFill = document.querySelector('#token-fill') as HTMLDivElement;
const downloadBar = document.querySelector('#download-bar') as HTMLDivElement;
const downloadFill = document.querySelector('#download-fill') as HTMLDivElement;
const downloadLabel = document.querySelector('#download-label') as HTMLSpanElement;

// ── State ─────────────────────────────────────────────────────────────────────

interface Turn {
  role: 'user' | 'assistant';
  content: string;
}

let running = false;
const history: Turn[] = [];

// ── Init ──────────────────────────────────────────────────────────────────────

generateBtn.addEventListener('click', () => void submit());
resetBtn.addEventListener('click', reset);
promptInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault();
    void submit();
  }
});

promptInput.disabled = false;
generateBtn.disabled = false;
promptInput.placeholder = 'Type a message… (Shift+Enter for newline)';
promptInput.focus();

// ── Helpers ───────────────────────────────────────────────────────────────────

function reset() {
  history.length = 0;
  outputDiv.replaceChildren();
  tokenText.textContent = '—';
  tokenFill.style.width = '0%';
  tokenFill.className = '';
}

function addBubble(role: 'user' | 'model' | 'error'): HTMLDivElement {
  const row = document.createElement('div');
  row.className = `row ${role}`;
  const bubble = document.createElement('div');
  bubble.className = 'bubble';
  row.appendChild(bubble);
  outputDiv.appendChild(row);
  outputDiv.scrollTop = outputDiv.scrollHeight;
  return bubble;
}

function updateTokens(inputTokens: number, totalTokens: number) {
  tokenText.textContent =
    totalTokens > 0
      ? `${inputTokens} / ${totalTokens} tokens`
      : inputTokens > 0
        ? `${inputTokens} tokens`
        : '—';
  if (totalTokens > 0) {
    const pct = Math.min((inputTokens / totalTokens) * 100, 100);
    tokenFill.style.width = `${pct}%`;
    tokenFill.className = pct >= 90 ? 'danger' : pct >= 75 ? 'warn' : '';
  }
}

function showDownload(loaded: number, total: number) {
  downloadBar.style.display = 'block';
  if (total > 0) {
    const pct = Math.min((loaded / total) * 100, 100);
    downloadLabel.textContent = `Downloading model: ${pct.toFixed(0)}%`;
    downloadFill.style.width = `${pct.toFixed(1)}%`;
    downloadFill.classList.remove('indeterminate');
  } else {
    downloadLabel.textContent = 'Downloading model…';
    downloadFill.style.width = '0%';
    downloadFill.classList.add('indeterminate');
  }
}

function hideDownload() {
  downloadBar.style.display = 'none';
  downloadFill.style.width = '0%';
  downloadFill.classList.remove('indeterminate');
}

// ── Generation ────────────────────────────────────────────────────────────────

async function submit() {
  const prompt = promptInput.value.trim();
  if (!prompt || running) return;

  running = true;
  promptInput.disabled = true;
  generateBtn.disabled = true;

  try {
    const userBubble = addBubble('user');
    userBubble.textContent = prompt;
    history.push({ role: 'user', content: prompt });
    promptInput.value = '';

    const systemPrompt = systemPromptInput.value.trim();
    const historyMessages = history.slice(0, -1).map((t) => ({
      role: t.role === 'assistant' ? ('model' as const) : ('user' as const),
      content: [{ text: t.content }],
    }));

    const modelBubble = addBubble('model');
    modelBubble.textContent = '…';

    let buffer = '';

    try {
      const response = await ai.generate({
        ...(historyMessages.length > 0 && { messages: historyMessages }),
        ...(systemPrompt && { system: systemPrompt }),
        prompt,
        config: {
          onDownloadProgress: (loaded: number, total: number) =>
            showDownload(loaded, total),
        },
        onChunk: (chunk) => {
          if (buffer === '') {
            modelBubble.textContent = '';
            hideDownload();
          }
          buffer += chunk.text ?? '';
          modelBubble.innerHTML = marked.parse(buffer) as string;
          outputDiv.scrollTop = outputDiv.scrollHeight;
        },
      });

      if (buffer === '') {
        // Non-streaming fallback: model returned the full response at once.
        hideDownload();
        buffer = response.text;
        modelBubble.innerHTML = marked.parse(buffer) as string;
        outputDiv.scrollTop = outputDiv.scrollHeight;
      }

      const { inputTokens = 0, totalTokens = 0 } = response.usage ?? {};
      updateTokens(Math.round(inputTokens), Math.round(totalTokens));

      history.push({ role: 'assistant', content: buffer });
    } catch (e) {
      hideDownload();
      if (buffer === '') modelBubble.remove();
      const errBubble = addBubble('error');
      errBubble.textContent = String(e);
      console.error(e);
    }
  } finally {
    running = false;
    promptInput.disabled = false;
    generateBtn.disabled = false;
    outputDiv.scrollTop = outputDiv.scrollHeight;
  }
}
