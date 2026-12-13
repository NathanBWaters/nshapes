export function safeJsonParse<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try { return JSON.parse(raw) as T; } catch { return fallback; }
}

export function generateId(prefix = 'p'): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 12)}`;
}

export function clampInt(val: unknown, min: number, max: number): number {
  return Math.max(min, Math.min(max, Math.round(Number(val) || 0)));
}

export function trimStr(val: unknown, max: number): string | undefined {
  return typeof val === 'string' && val.trim() ? val.trim().slice(0, max) : undefined;
}

export function ensureColumns(sql: SqlStorage, table: string, columns: readonly (readonly [string, string])[]): void {
  const existing = new Set(sql.exec<{ name: string }>(`PRAGMA table_info(${table})`).toArray().map(c => c.name));
  for (const [col, def] of columns) {
    if (!existing.has(col)) sql.exec(`ALTER TABLE ${table} ADD COLUMN ${col} ${def}`);
  }
}

export function sqlOne<T extends Record<string, SqlStorageValue>>(sql: SqlStorage, query: string, ...args: SqlStorageValue[]): T | null {
  return sql.exec<T>(query, ...args).toArray()[0] ?? null;
}

export function sqlAll<T extends Record<string, SqlStorageValue>>(sql: SqlStorage, query: string, ...args: SqlStorageValue[]): T[] {
  return sql.exec<T>(query, ...args).toArray();
}
