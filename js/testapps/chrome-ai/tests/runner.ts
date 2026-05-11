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

export interface TestResult {
  name: string;
  status: 'pass' | 'fail' | 'skip';
  error?: unknown;
  durationMs: number;
}

class SkipSignal extends Error {}

export function skip(reason?: string): never {
  throw new SkipSignal(reason ?? 'skipped');
}

type TestFn = () => Promise<void>;

interface TestCase {
  name: string;
  fn: TestFn;
}

export interface Suite {
  test(name: string, fn: TestFn): void;
  run(onResult?: (r: TestResult) => void): Promise<TestResult[]>;
}

export function suite(): Suite {
  const cases: TestCase[] = [];

  return {
    test(name, fn) {
      cases.push({ name, fn });
    },

    async run(onResult) {
      const results: TestResult[] = [];
      for (const { name, fn } of cases) {
        const start = Date.now();
        try {
          await fn();
          const r: TestResult = {
            name,
            status: 'pass',
            durationMs: Date.now() - start,
          };
          results.push(r);
          onResult?.(r);
        } catch (e) {
          const r: TestResult = {
            name,
            status: e instanceof SkipSignal ? 'skip' : 'fail',
            error: e instanceof SkipSignal ? undefined : e,
            durationMs: Date.now() - start,
          };
          results.push(r);
          onResult?.(r);
        }
      }
      return results;
    },
  };
}

export function renderResult(result: TestResult, list: HTMLUListElement): void {
  const icon =
    result.status === 'pass' ? '✓' : result.status === 'skip' ? '⊘' : '✗';
  const li = document.createElement('li');
  li.className = `result ${result.status}`;
  li.innerHTML = `
    <span class="icon">${icon}</span>
    <span class="name">${result.name}</span>
    <span class="duration">${result.durationMs}ms</span>
  `;
  if (result.error) {
    const pre = document.createElement('pre');
    pre.className = 'error';
    pre.textContent =
      result.error instanceof Error
        ? `${result.error.message}\n${result.error.stack ?? ''}`
        : String(result.error);
    li.appendChild(pre);
  }
  list.appendChild(li);
}

export function renderSummary(
  results: TestResult[],
  el: HTMLElement
): void {
  const passed = results.filter((r) => r.status === 'pass').length;
  const failed = results.filter((r) => r.status === 'fail').length;
  const skipped = results.filter((r) => r.status === 'skip').length;
  el.className = `summary ${failed > 0 ? 'fail' : 'pass'}`;
  el.textContent = `${passed} passed · ${failed} failed · ${skipped} skipped`;
}
