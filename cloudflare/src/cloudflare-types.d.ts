export {};

declare global {
  interface D1Meta {
    changes?: number;
  }
  interface D1Result<T = unknown> {
    results?: T[];
    meta: D1Meta;
  }
  interface D1PreparedStatement {
    bind(...values: unknown[]): D1PreparedStatement;
    first<T = unknown>(colName?: string): Promise<T | null>;
    run<T = unknown>(): Promise<D1Result<T>>;
    all<T = unknown>(): Promise<D1Result<T>>;
  }
  interface D1Database {
    prepare(query: string): D1PreparedStatement;
    batch<T = unknown>(statements: D1PreparedStatement[]): Promise<D1Result<T>[]>;
  }
  interface Fetcher {
    fetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response>;
  }
  interface ScheduledEvent {
    readonly scheduledTime: number;
    readonly cron: string;
  }
}
