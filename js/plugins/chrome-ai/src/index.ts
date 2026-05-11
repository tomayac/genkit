/**
 * Copyright 2024 Google LLC
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

/// <reference types="@types/dom-chromium-ai" />

import {
  modelActionMetadata,
  z,
  type ActionMetadata,
  type Genkit,
  type ModelReference,
} from 'genkit';
import {
  modelRef,
  type GenerateRequest,
  type GenerateResponseData,
  type ModelInfo,
} from 'genkit/model';
import { genkitPlugin, type GenkitPlugin } from 'genkit/plugin';

const PLUGIN_NAME = 'chrome';
const MODEL_NAME = 'gemini-nano';

const CHROME_MODEL_INFO: ModelInfo = {
  supports: {
    multiturn: true,
    media: false,
    tools: false,
    systemRole: true,
    // The Prompt API supports responseConstraint for structured JSON output.
    // Declaring native constrained support bypasses genkit prompt-injection
    // simulation so the schema arrives in input.output.schema for the handler.
    constrained: 'all',
  },
};

export const ChromeAIConfigSchema = z.object({
  // temperature and topK are only available in Chrome extension contexts
  temperature: z.number().optional(),
  topK: z.number().optional(),
  signal: z.any().optional(),
  responseConstraint: z.any().optional(),
  expectedInputs: z
    .array(
      z.object({
        type: z.enum(['text', 'image', 'audio']),
        languages: z.array(z.string()).optional(),
      })
    )
    .optional(),
  expectedOutputs: z
    .array(
      z.object({
        type: z.enum(['text', 'image', 'audio']),
        languages: z.array(z.string()).optional(),
      })
    )
    .optional(),
  // Called with (loaded, total) bytes during model download
  onDownloadProgress: z.any().optional(),
});

export type ChromeAIConfig = z.infer<typeof ChromeAIConfigSchema>;

export type ChromeAIPlugin = {
  (): GenkitPlugin;
  model(config?: ChromeAIConfig): ModelReference<typeof ChromeAIConfigSchema>;
};

function defineGeminiNanoModel(ai: Genkit) {
  return ai.defineModel(
    {
      name: `${PLUGIN_NAME}/${MODEL_NAME}`,
      label: 'Chrome Built-in AI - Gemini Nano',
      configSchema: ChromeAIConfigSchema,
      supports: {
        multiturn: true,
        media: false,
        tools: false,
        systemRole: true,
        constrained: 'all',
      },
    },
    async (input: GenerateRequest, streamingCallback) => {
      if (typeof LanguageModel === 'undefined') {
        throw new Error(
          'Chrome Built-in AI is not available. ' +
            'This plugin requires a Chrome browser with the Prompt API enabled.'
        );
      }

      const config = (input.config as ChromeAIConfig) ?? {};

      const createOptions: LanguageModelCreateOptions = {};

      // temperature and topK are extension-context-only options
      if (config.temperature !== undefined) {
        (createOptions as Record<string, unknown>)['temperature'] =
          config.temperature;
      }
      if (config.topK !== undefined) {
        (createOptions as Record<string, unknown>)['topK'] = config.topK;
      }
      if (config.expectedInputs) {
        createOptions.expectedInputs =
          config.expectedInputs as LanguageModelExpected[];
      }
      if (config.expectedOutputs) {
        createOptions.expectedOutputs =
          config.expectedOutputs as LanguageModelExpected[];
      }
      if (config.onDownloadProgress) {
        const onProgress = config.onDownloadProgress as (
          loaded: number,
          total: number
        ) => void;
        createOptions.monitor = (m) => {
          m.addEventListener('downloadprogress', (e) => {
            onProgress((e as ProgressEvent).loaded, (e as ProgressEvent).total);
          });
        };
      }

      // Separate system messages from conversation messages
      const systemMessages = input.messages.filter((m) => m.role === 'system');
      const conversationMessages = input.messages.filter(
        (m) => m.role !== 'system'
      );

      // Build initialPrompts: system prompt first (if any), then conversation
      // history (everything except the last user message, which is the prompt)
      const historyMessages: LanguageModelMessage[] = conversationMessages
        .slice(0, -1)
        .map((msg) => ({
          role: (msg.role === 'model' ? 'assistant' : 'user') as LanguageModelMessageRole,
          content: msg.content.map((c) => c.text ?? '').join(''),
        }));

      if (systemMessages.length > 0) {
        const systemContent = systemMessages
          .map((m) => m.content.map((c) => c.text ?? '').join(''))
          .join('');
        createOptions.initialPrompts = [
          { role: 'system', content: systemContent },
          ...historyMessages,
        ];
      } else if (historyMessages.length > 0) {
        createOptions.initialPrompts = historyMessages;
      }

      const availability = await LanguageModel.availability(createOptions);
      if (availability === 'unavailable') {
        throw new Error(
          'Chrome Built-in AI (Gemini Nano) is unavailable on this device.'
        );
      }

      const session = await LanguageModel.create(createOptions);
      try {
        const lastMsg = conversationMessages[conversationMessages.length - 1];
        const promptText =
          lastMsg?.content.map((c) => c.text ?? '').join('') ?? '';

        const promptOptions: LanguageModelPromptOptions = {};
        if (config.signal) {
          promptOptions.signal = config.signal as AbortSignal;
        }
        // config.responseConstraint takes precedence; fall back to the JSON
        // Schema derived from output.schema (used by ai.generate({ output: { schema } })).
        if (config.responseConstraint !== undefined) {
          promptOptions.responseConstraint =
            config.responseConstraint as Record<string, unknown>;
        } else if (input.output?.schema) {
          promptOptions.responseConstraint = input.output.schema as Record<
            string,
            unknown
          >;
        }

        console.log('[chrome-ai] input.output:', JSON.stringify(input.output));
        console.log('[chrome-ai] responseConstraint:', JSON.stringify(promptOptions.responseConstraint));
        console.log('[chrome-ai] promptText:', promptText);

        let fullText: string;

        if (streamingCallback) {
          const reader = (
            session.promptStreaming(
              promptText,
              promptOptions
            ) as ReadableStream<string>
          ).getReader();
          fullText = '';
          try {
            while (true) {
              const { done, value } = await reader.read();
              if (done) break;
              streamingCallback({ index: 0, content: [{ text: value }] });
              fullText += value;
            }
          } finally {
            reader.releaseLock();
          }
        } else {
          fullText = await session.prompt(promptText, promptOptions);
          console.log('[chrome-ai] model raw response:', fullText);
        }

        return {
          message: { role: 'model', content: [{ text: fullText }] },
          usage: {
            inputTokens: Math.round(session.contextUsage ?? 0),
            totalTokens: Math.round(session.contextWindow ?? 0),
          },
          finishReason: 'stop',
        } as GenerateResponseData;
      } finally {
        session.destroy();
      }
    }
  );
}

function chromeAIPlugin(): GenkitPlugin {
  return genkitPlugin(
    PLUGIN_NAME,
    async (ai: Genkit) => {
      defineGeminiNanoModel(ai);
    },
    undefined,
    async (): Promise<ActionMetadata[]> => [
      modelActionMetadata({
        name: `${PLUGIN_NAME}/${MODEL_NAME}`,
        info: CHROME_MODEL_INFO,
      }),
    ]
  );
}

/**
 * Returns the model's sampling parameter ranges. Only available in Chrome
 * extension contexts or with the Prompt API Sampling Parameters origin trial;
 * resolves to null in regular web pages.
 */
export async function getLanguageModelParams(): Promise<LanguageModelParams | null> {
  if (typeof LanguageModel === 'undefined') return null;
  try {
    return await LanguageModel.params();
  } catch {
    return null;
  }
}

/**
 * Returns the availability of Chrome Built-in AI on this device.
 * Returns 'unavailable' if the Prompt API is not present at all (non-Chrome
 * browser or flag not enabled), or the value from LanguageModel.availability()
 * otherwise ('available', 'downloadable', 'downloading', or 'unavailable').
 */
export async function checkAvailability(
  options?: LanguageModelCreateCoreOptions
): Promise<'available' | 'downloadable' | 'downloading' | 'unavailable'> {
  if (typeof LanguageModel === 'undefined') return 'unavailable';
  return LanguageModel.availability(options);
}

export const chromeAI = chromeAIPlugin as ChromeAIPlugin;
(chromeAI as unknown as Record<string, unknown>)['model'] = (
  config?: ChromeAIConfig
) =>
  modelRef({
    name: `${PLUGIN_NAME}/${MODEL_NAME}`,
    config,
    configSchema: ChromeAIConfigSchema,
  });
