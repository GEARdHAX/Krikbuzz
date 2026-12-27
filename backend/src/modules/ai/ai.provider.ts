export interface AiGenerateOptions {
  timeoutMs?: number;
  maxTokens?: number;
}

export interface AiProvider {
  name: string;
  model?: string;
  generateText(prompt: string, options?: AiGenerateOptions): Promise<string>;
}

const DEFAULT_TIMEOUT_MS = 2500;

export function withAiTimeout<T>(
  promise: Promise<T>,
  timeoutMs = DEFAULT_TIMEOUT_MS
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`AI provider timed out after ${timeoutMs}ms`));
    }, timeoutMs);

    promise
      .then((value) => {
        clearTimeout(timer);
        resolve(value);
      })
      .catch((error) => {
        clearTimeout(timer);
        reject(error);
      });
  });
}

let activeProvider: AiProvider | null = null;

export function setAiProvider(provider: AiProvider | null): void {
  activeProvider = provider;
}

export function getAiProvider(): AiProvider | null {
  return activeProvider;
}
