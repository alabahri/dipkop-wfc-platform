import type { DbDriver, SqlQueryResult } from "./types";

interface GatewayResponse<T = Record<string, unknown>> {
  rows?: T[];
  rowCount?: number;
  changes?: number;
  ok?: boolean;
  error?: string;
}

export class EdgePgDriver implements DbDriver {
  readonly dialect = "postgres" as const;

  constructor(
    private readonly gatewayUrl: string,
    private readonly gatewaySecret: string
  ) {}

  private async callGateway<T = Record<string, unknown>>(
    payload: Record<string, unknown>
  ): Promise<GatewayResponse<T>> {
    const res = await fetch(this.gatewayUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-dipkop-gateway-key": this.gatewaySecret,
      },
      body: JSON.stringify(payload),
      cache: "no-store",
    });

    const json = (await res.json().catch(() => ({}))) as GatewayResponse<T>;
    if (!res.ok) {
      throw new Error(json.error || `Edge DB Gateway HTTP ${res.status}`);
    }
    return json;
  }

  async query<T = Record<string, unknown>>(
    sql: string,
    params: unknown[] = []
  ): Promise<SqlQueryResult<T>> {
    const cleanParams = params.map((p) => (p === undefined ? null : p));
    const res = await this.callGateway<T>({
      op: "query",
      sql,
      params: cleanParams,
    });
    const rows = res.rows ?? [];
    return { rows, rowCount: res.rowCount ?? rows.length };
  }

  async execute(
    sql: string,
    params: unknown[] = []
  ): Promise<{ changes: number }> {
    const cleanParams = params.map((p) => (p === undefined ? null : p));
    const res = await this.callGateway({
      op: "execute",
      sql,
      params: cleanParams,
    });
    return { changes: Number(res.changes ?? 0) };
  }

  async execBatch(sql: string): Promise<void> {
    await this.callGateway({ op: "execBatch", sql });
  }

  async transaction<T>(fn: (tx: DbDriver) => Promise<T>): Promise<T> {
    // Execute sequentially via gateway (single-statement HTTP fallback)
    // All critical atomic operations use single-statement conditional UPDATE/INSERT
    return fn(this);
  }
}
