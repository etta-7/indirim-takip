import { expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { dashboardOwner, withOwner } from "./auth/dashboard";
import { listProducts, removeProduct, updateProductTargets, addProduct } from "./db/products";
import { sql } from "@vercel/postgres";

vi.mock("next/cache", () => ({ unstable_noStore: () => {} }));
vi.mock("@vercel/postgres", () => ({
  sql: vi.fn(async (q: TemplateStringsArray) => ({ rows: q[0].includes("INSERT") ? [{id: 1}] : [], rowCount: 0 })),
}));

it("isolates concurrent panel requests including edits by guessed id", async () => {
  vi.stubEnv("DASHBOARD_TOKEN", "first");
  vi.stubEnv("DASHBOARD_TOKEN_2", "second");
  const resolve = (token: string) => dashboardOwner(new NextRequest("https://example.org", {
    headers: { "X-Dashboard-Token": token },
  }));
  try {
    expect(resolve("unknown")).toBeNull();
    expect(resolve("first")).toBe(1);
    expect(resolve("second")).toBe(2);
    await Promise.all(["first", "second"].map(token => withOwner(resolve(token)!, async () => {
      await listProducts();
      await addProduct("same-url", "site", 5);
    })));
    const calls = vi.mocked(sql).mock.calls;
    expect(calls.map(c => c[1])).toEqual([1, 2, 1, 2]);
    expect(calls[0][0].join("?")).toContain("WHERE owner_id = ?");
    expect(calls[2][0].join("?")).toContain("products (owner_id, url");
    await withOwner(2, async () => {
      expect(await removeProduct(77)).toBe(false);
      expect(await updateProductTargets(77, { target_price: 1, target_drop_percent: null })).toBeNull();
    });
    for (const call of calls.slice(4)) {
      expect(call[0].join("?")).toContain("WHERE owner_id = ? AND id = ?");
      expect(call.slice(-2)).toEqual([2, 77]);
    }
  } finally {
    vi.unstubAllEnvs();
  }
});
