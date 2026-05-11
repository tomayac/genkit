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
import { z } from 'zod';
import { renderResult, renderSummary, skip, suite } from './runner';

// ── DOM setup ─────────────────────────────────────────────────────────────────

const statusEl = document.getElementById('genkit-status') as HTMLParagraphElement;
const summaryEl = document.getElementById('genkit-summary') as HTMLDivElement;
const list = document.getElementById('genkit-result-list') as HTMLUListElement;

// ── Genkit setup ──────────────────────────────────────────────────────────────

// Mirror of the user's recipe generator setup:
//   const ai = genkit({ plugins: [googleAI()], model: googleAI.model('gemini-2.0-flash') });
// Here we swap googleAI for chromeAI — the rest of the flow code is identical.

const ai = genkit({
  plugins: [chromeAI()],
  model: chromeAI.model(),
  // Disable file-system prompt folder scanning (not available in browsers).
  promptDir: null,
});

// ── Schemas ───────────────────────────────────────────────────────────────────

const RecipeSchema = z.object({
  title: z.string(),
  ingredients: z.array(z.string()),
  steps: z.array(z.string()),
});

type Recipe = z.infer<typeof RecipeSchema>;

// ── Flows ─────────────────────────────────────────────────────────────────────

// Mirror of the user's recipeGeneratorFlow — identical structure, different model.
const recipeGeneratorFlow = ai.defineFlow(
  {
    name: 'recipeGeneratorFlow',
    inputSchema: z.object({ ingredient: z.string() }),
    outputSchema: RecipeSchema,
  },
  async (input) => {
    const { output } = await ai.generate({
      prompt: `Create a simple recipe that uses ${input.ingredient} as the main ingredient. Keep it to 3 steps maximum.`,
      output: { schema: RecipeSchema },
    });
    if (!output) throw new Error('No structured output returned');
    return output;
  }
);

// ── Test suite ────────────────────────────────────────────────────────────────

const s = suite();

let modelAvailable = false;

// --- availability (re-check via Genkit layer) ---------------------------------

s.test('genkit: plugin initialises and model is reachable', async () => {
  // genkit({ plugins: [chromeAI()] }) ran at module load time above.
  // Probe the model via ai.generate() — if it throws, the device is not set
  // up rather than the plugin being broken, so we skip rather than fail.
  try {
    await ai.generate('Say "ready".');
    modelAvailable = true;
  } catch (e) {
    skip(
      `Model unavailable: ${e}. See README for setup instructions.`
    );
  }
});

// --- ai.generate() basic -----------------------------------------------------

s.test('genkit: ai.generate() returns text', async () => {
  if (!modelAvailable) skip('model unavailable');

  const response = await ai.generate('Just say "Hi". Nothing else.');
  const text = response.text;
  if (!/hi/i.test(text)) {
    throw new Error(`Expected "Hi" in response, got: "${text}"`);
  }
});

// --- ai.generate() system role -----------------------------------------------

s.test('genkit: ai.generate() system role', async () => {
  if (!modelAvailable) skip('model unavailable');

  const response = await ai.generate({
    system: 'No matter what the user says, respond only with the word "Bye".',
    prompt: 'Hi',
  });
  if (!/bye/i.test(response.text)) {
    throw new Error(`Expected "Bye" in response, got: "${response.text}"`);
  }
});

// --- ai.generate() multi-turn history ----------------------------------------

s.test('genkit: ai.generate() multi-turn history', async () => {
  if (!modelAvailable) skip('model unavailable');

  // First turn
  const turn1 = await ai.generate(
    'My name is Glorb. Just acknowledge with "Got it, Glorb."'
  );

  // Second turn — pass history exactly as in genkit docs
  const turn2 = await ai.generate({
    messages: [
      {
        role: 'user',
        content: [
          {
            text: 'My name is Glorb. Just acknowledge with "Got it, Glorb."',
          },
        ],
      },
      { role: 'model', content: [{ text: turn1.text }] },
      { role: 'user', content: [{ text: "What's my name?" }] },
    ],
  });

  if (!/glorb/i.test(turn2.text)) {
    throw new Error(`Expected "Glorb" in response, got: "${turn2.text}"`);
  }
});

// --- ai.generate() streaming -------------------------------------------------

s.test('genkit: ai.generate() streaming via onChunk', async () => {
  if (!modelAvailable) skip('model unavailable');

  let chunkCount = 0;
  let fullText = '';

  await ai.generate({
    prompt: 'Count from 1 to 3, one number per line.',
    onChunk: (chunk) => {
      chunkCount++;
      fullText += chunk.text;
    },
  });

  if (chunkCount === 0) throw new Error('No chunks received');
  if (!fullText.trim()) throw new Error('Empty streamed response');
});

// --- ai.defineFlow() structured output ---------------------------------------
// Direct mirror of the user's recipe generator example.

s.test('genkit: recipeGeneratorFlow returns structured Recipe', async () => {
  if (!modelAvailable) skip('model unavailable');

  const recipe = (await recipeGeneratorFlow({ ingredient: 'potatoes' })) as Recipe;
  console.log('[recipe test] raw recipe:', JSON.stringify(recipe));

  if (typeof recipe.title !== 'string' || !recipe.title) {
    throw new Error(`Expected recipe.title to be a non-empty string, got: ${JSON.stringify(recipe.title)}`);
  }
  if (!Array.isArray(recipe.ingredients) || recipe.ingredients.length === 0) {
    throw new Error(`Expected recipe.ingredients to be a non-empty array, got: ${JSON.stringify(recipe.ingredients)}`);
  }
  if (!Array.isArray(recipe.steps) || recipe.steps.length === 0) {
    throw new Error(`Expected recipe.steps to be a non-empty array`);
  }
});

// ── Run ───────────────────────────────────────────────────────────────────────

statusEl.textContent = 'Running genkit integration tests…';

const results = await s.run((result) => {
  renderResult(result, list);
});

renderSummary(results, summaryEl);

const failed = results.filter((r) => r.status === 'fail').length;
statusEl.textContent =
  failed === 0 ? 'Done.' : `Done — ${failed} test(s) failed.`;

const passed = results.filter((r) => r.status === 'pass').length;
const skipped = results.filter((r) => r.status === 'skip').length;
console.log(
  `[genkit integration] Tests: ${passed} passed, ${failed} failed, ${skipped} skipped`
);
if (failed > 0) {
  results
    .filter((r) => r.status === 'fail')
    .forEach((r) => console.error(`✗ ${r.name}`, r.error));
}
