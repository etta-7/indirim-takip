import { currentOwner } from "../owner";
import { sql } from "@vercel/postgres";
import { unstable_noStore as noStore } from "next/cache";
import type { Product } from "./types";

function rowToProduct(row: Record<string, unknown>): Product {
  return {
    id: Number(row.id),
    url: String(row.url),
    site: String(row.site),
    title: row.title != null ? String(row.title) : null,
    target_price: Number(row.target_price),
    last_price: row.last_price != null ? Number(row.last_price) : null,
    last_checked_at: row.last_checked_at != null ? String(row.last_checked_at) : null,
    notify_cooldown_until:
      row.notify_cooldown_until != null ? String(row.notify_cooldown_until) : null,
    target_drop_percent:
      row.target_drop_percent != null ? Number(row.target_drop_percent) : null,
    baseline_price: row.baseline_price != null ? Number(row.baseline_price) : null,
  };
}

export async function listProducts(): Promise<Product[]> {
  noStore(); // Sorgu sonuçları Next.js veri önbelleğine alınmasın.
  const { rows } = await sql`SELECT * FROM products WHERE owner_id = ${currentOwner()} ORDER BY id`;
  return rows.map((r) => rowToProduct(r as Record<string, unknown>));
}

/** Fallback when pooled SELECT * sporadically returns zero rows while COUNT(*) > 0 on Neon. */
export async function listProductsResilient(): Promise<Product[]> {
  noStore(); // Sorgu sonuçları Next.js veri önbelleğine alınmasın.
  const primary = await listProducts();
  if (primary.length > 0) return primary;

  const { rows: idRows } = await sql`SELECT id FROM products WHERE owner_id = ${currentOwner()} ORDER BY id`;
  if (idRows.length > 0) {
    const loaded: Product[] = [];
    for (const row of idRows) {
      const id = Number((row as { id: unknown }).id);
      if (!Number.isFinite(id)) continue;
      const p = await getProduct(id);
      if (p) loaded.push(p);
    }
    if (loaded.length > 0) return loaded;
  }

  const { rows } = await sql`
    SELECT
      id,
      url,
      site,
      title,
      target_price,
      last_price,
      last_checked_at,
      notify_cooldown_until,
      target_drop_percent,
      baseline_price
    FROM products WHERE owner_id = ${currentOwner()}
    ORDER BY id
  `;
  return rows.map((r) => rowToProduct(r as Record<string, unknown>));
}

export async function getProduct(id: number): Promise<Product | null> {
  noStore(); // Sorgu sonuçları Next.js veri önbelleğine alınmasın.
  const { rows } = await sql`SELECT * FROM products WHERE owner_id = ${currentOwner()} AND id = ${id}`;
  if (!rows.length) return null;
  return rowToProduct(rows[0] as Record<string, unknown>);
}

export async function addProduct(
  url: string,
  site: string,
  targetPrice: number,
  opts: {
    target_drop_percent?: number | null;
    baseline_price?: number | null;
  } = {}
): Promise<Product> {
  noStore(); // Sorgu sonuçları Next.js veri önbelleğine alınmasın.
  const { rows } = await sql`
    INSERT INTO products (owner_id, url, site, target_price, target_drop_percent, baseline_price)
    VALUES (${currentOwner()},
      ${url},
      ${site},
      ${targetPrice},
      ${opts.target_drop_percent ?? null},
      ${opts.baseline_price ?? null}
    )
    RETURNING *
  `;
  return rowToProduct(rows[0] as Record<string, unknown>);
}

export async function removeProduct(id: number): Promise<boolean> {
  noStore(); // Sorgu sonuçları Next.js veri önbelleğine alınmasın.
  const { rowCount } = await sql`DELETE FROM products WHERE owner_id = ${currentOwner()} AND id = ${id}`;
  return (rowCount ?? 0) > 0;
}

export async function countProducts(): Promise<number> {
  noStore(); // Sorgu sonuçları Next.js veri önbelleğine alınmasın.
  const { rows } = await sql`SELECT COUNT(*)::int AS c FROM products WHERE owner_id = ${currentOwner()}`;
  return Number(rows[0]?.c ?? 0);
}

export type ProductDbStats = {
  count: number;
  latestCheck: string | null;
  /** True when count > 0 and MAX(last_checked_at) is null or older than maxAgeMs (uses Postgres NOW()). */
  checkStale: boolean;
};

const DEFAULT_STALE_MS = 28 * 60 * 1000;

/** Same as SQL staleness predicate — for tests and docs. */
export function isCheckStale(
  count: number,
  latestCheck: string | null,
  maxAgeMs: number,
  nowMs: number = Date.now()
): boolean {
  if (count <= 0) return false;
  if (latestCheck == null) return true;
  const t = new Date(latestCheck).getTime();
  if (Number.isNaN(t)) return true;
  return nowMs - t >= maxAgeMs;
}

/** Single-query count, latest check, and staleness (one snapshot — avoids mismatched health fields). */
export async function productDbStats(
  maxAgeMs = DEFAULT_STALE_MS
): Promise<ProductDbStats> {
  noStore(); // Sorgu sonuçları Next.js veri önbelleğine alınmasın.
  const { rows: statsRows } = await sql`
    SELECT COUNT(*)::int AS c, MAX(last_checked_at) AS t FROM products WHERE owner_id = ${currentOwner()}
  `;
  const row = statsRows[0] as Record<string, unknown> | undefined;
  const count = Number(row?.c ?? 0);
  const latestCheck = formatTimestamptz(row?.t);
  return {
    count,
    latestCheck,
    checkStale: isCheckStale(count, latestCheck, maxAgeMs),
  };
}

function formatTimestamptz(value: unknown): string | null {
  if (value == null) return null;
  if (value instanceof Date) return value.toISOString();
  const s = String(value);
  const ms = new Date(s).getTime();
  if (!Number.isNaN(ms)) return new Date(ms).toISOString();
  return s;
}

export async function latestCheckTime(): Promise<string | null> {
  noStore(); // Sorgu sonuçları Next.js veri önbelleğine alınmasın.
  const { rows } = await sql`SELECT MAX(last_checked_at) AS t FROM products WHERE owner_id = ${currentOwner()}`;
  return formatTimestamptz(rows[0]?.t);
}

export async function updateAfterCheck(
  productId: number,
  data: {
    title?: string | null;
    last_price: number;
    notify_cooldown_until?: string | null;
    baseline_price?: number | null;
  }
): Promise<void> {
  noStore(); // Sorgu sonuçları Next.js veri önbelleğine alınmasın.
  const now = new Date().toISOString();
  await sql`
    UPDATE products
    SET
      title = COALESCE(${data.title ?? null}, title),
      last_price = ${data.last_price},
      last_checked_at = ${now}::timestamptz,
      notify_cooldown_until = COALESCE(
        ${data.notify_cooldown_until ?? null}::timestamptz,
        notify_cooldown_until
      ),
      baseline_price = COALESCE(${data.baseline_price ?? null}, baseline_price)
    WHERE owner_id = ${currentOwner()} AND id = ${productId}
  `;
}

export async function updateProductTargets(
  id: number,
  data: {
    target_price: number;
    target_drop_percent: number | null;
    reset_baseline?: boolean;
  }
): Promise<Product | null> {
  noStore(); // Sorgu sonuçları Next.js veri önbelleğine alınmasın.
  // Hedef değişince eski bildirim beklemesini kaldır; yeni hedef hemen tetiklenebilsin.
  const { rows } = await sql`
    UPDATE products
    SET
      target_price = ${data.target_price},
      target_drop_percent = ${data.target_drop_percent},
      notify_cooldown_until = NULL,
      baseline_price = CASE
        WHEN ${data.reset_baseline ? true : false}::boolean AND last_price IS NOT NULL
        THEN last_price
        ELSE baseline_price
      END
    WHERE owner_id = ${currentOwner()} AND id = ${id}
    RETURNING *
  `;
  if (!rows.length) return null;
  return rowToProduct(rows[0] as Record<string, unknown>);
}
