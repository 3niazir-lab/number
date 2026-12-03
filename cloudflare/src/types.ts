export interface D1PreparedStatementLike {
  bind(...values: unknown[]): D1PreparedStatementLike;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  all<T = Record<string, unknown>>(): Promise<{ results: T[] }>;
  run(): Promise<{ meta?: { changes?: number } }>;
}

export interface D1DatabaseLike {
  prepare(query: string): D1PreparedStatementLike;
}

export interface QueueLike<T = unknown> {
  send(message: T): Promise<void>;
}

export interface R2ObjectBodyLike {
  arrayBuffer(): Promise<ArrayBuffer>;
  body: ReadableStream | null;
}

export interface R2BucketLike {
  put(
    key: string,
    value: string | ArrayBuffer | Uint8Array,
    options?: { httpMetadata?: { contentType?: string } }
  ): Promise<void>;
  get(key: string): Promise<R2ObjectBodyLike | null>;
  delete(key: string): Promise<void>;
}

export type QueueJobPayload =
  | {
      kind: 'optin_record';
      updateId: number;
      phoneE164: string;
      campaignCode: string | null;
      consentAt: string;
    }
  | {
      kind: 'generate_export';
      exportId: string;
      campaignId: string | null;
      format: 'csv' | 'txt' | 'csv_report';
      r2Key: string;
    };

export interface WorkerEnv {
  DB: D1DatabaseLike;
  OPTIN_QUEUE: QueueLike<QueueJobPayload>;
  EXPORTS_BUCKET: R2BucketLike;
  ADMIN_PASSCODE?: string;
  TELEGRAM_BOT_TOKEN?: string;
  TELEGRAM_BOT_USERNAME?: string;
  TELEGRAM_WEBHOOK_SECRET?: string;
  TELEGRAM_ADMIN_CHAT_ID?: string;
  WEBHOOK_SECRET_PATH?: string;
}
