import { NextRequest, NextResponse } from "next/server";
import { withOwner } from "@/lib/owner";
import { getCronSecret } from "@/lib/env";
import { checkAllPrices, getLastRun } from "@/lib/price-checker";

export const dynamic = "force-dynamic";
export const maxDuration = 300;
// GET rotasında veritabanı sorguları önbelleğe alınıyordu; cron hep boş liste görüyordu.
export const fetchCache = "force-no-store";
export const revalidate = 0;

export async function GET(req: NextRequest) {
  const auth = req.headers.get("authorization") ?? "";
  const bearer = auth.toLowerCase().startsWith("bearer ") ? auth.slice(7).trim() : "";
  const headerSecret = req.headers.get("x-cron-secret")?.trim() ?? "";
  let secret: string;
  try {
    secret = getCronSecret();
  } catch {
    return NextResponse.json({ detail: "CRON_SECRET not configured" }, { status: 500 });
  }
  if (bearer !== secret && headerSecret !== secret) {
    return NextResponse.json({ detail: "Unauthorized" }, { status: 401 });
  }
  const first = await checkAllPrices();
  const second = await withOwner(2, () => checkAllPrices());
  const lastRun = getLastRun();
  return NextResponse.json({
    ok_count: first.ok + second.ok,
    failed_count: first.failed + second.failed,
    last_run: lastRun ? lastRun.toISOString() : null,
  });
}
