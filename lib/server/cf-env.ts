import { getCloudflareContext } from '@opennextjs/cloudflare';

export interface D1PreparedLike {
  bind(...values: unknown[]): D1PreparedLike;
  all<T = Record<string, unknown>>(): Promise<{ results?: T[] }>;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  run(): Promise<{ meta?: { changes?: number } }>;
}

export interface D1DatabaseLike {
  prepare(query: string): D1PreparedLike;
  batch(statements: D1PreparedLike[]): Promise<Array<{ meta?: { changes?: number } }>>;
}

export interface R2ObjectLike {
  arrayBuffer(): Promise<ArrayBuffer>;
}

export interface R2BucketLike {
  put(key: string, value: ArrayBuffer | Uint8Array | string): Promise<unknown>;
  get(key: string): Promise<R2ObjectLike | null>;
}

export interface RuntimeCloudflareEnv {
  DB?: D1DatabaseLike;
  EXPORTS_BUCKET?: R2BucketLike;
  ADMIN_PASSCODE?: string;
  TELEGRAM_BOT_TOKEN?: string;
  TELEGRAM_WEBHOOK_SECRET?: string;
  TELEGRAM_ADMIN_CHAT_ID?: string;
  TELEGRAM_BOT_USERNAME?: string;
  APP_URL?: string;
}

const CF_CONTEXT_SYMBOL = Symbol.for('__cloudflare-context__');

export async function getRuntimeCloudflareEnv(): Promise<RuntimeCloudflareEnv> {
  const globalCtx = (globalThis as Record<symbol, unknown>)[CF_CONTEXT_SYMBOL] as
    | { env?: RuntimeCloudflareEnv }
    | undefined;
  if (globalCtx?.env) {
    return globalCtx.env;
  }

  try {
    const ctx = await getCloudflareContext({ async: true });
    return (ctx?.env ?? {}) as RuntimeCloudflareEnv;
  } catch {
    return {};
  }
}

export async function getRuntimeEnvVar(
  key: keyof Pick<
    RuntimeCloudflareEnv,
    | 'ADMIN_PASSCODE'
    | 'TELEGRAM_BOT_TOKEN'
    | 'TELEGRAM_WEBHOOK_SECRET'
    | 'TELEGRAM_ADMIN_CHAT_ID'
    | 'TELEGRAM_BOT_USERNAME'
    | 'APP_URL'
  >
): Promise<string | undefined> {
  const cfEnv = await getRuntimeCloudflareEnv();
  const cfVal = cfEnv[key];
  if (typeof cfVal === 'string' && cfVal.trim().length > 0) {
    return cfVal.trim();
  }
  const nodeVal = process.env[key];
  if (typeof nodeVal === 'string' && nodeVal.trim().length > 0) {
    return nodeVal.trim();
  }
  return undefined;
}
