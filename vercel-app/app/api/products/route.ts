import { NextRequest, NextResponse } from "next/server";
import { dashboardOwner, withOwner } from "@/lib/auth/dashboard";
import { latestCheckTime, listProducts } from "@/lib/db/products";
import { productToDict } from "@/lib/db/types";
import { addProductFromRequest } from "@/lib/product-ops";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const owner = dashboardOwner(req);
  if (!owner) {
    return NextResponse.json({ detail: "Geçersiz veya eksik panel anahtarı." }, { status: 401 });
  }
  return withOwner(owner, async () => {
    const products = await listProducts();
    const latest_check = await latestCheckTime();
    return NextResponse.json({ products: products.map(productToDict), latest_check });
  });
}

export async function POST(req: NextRequest) {
  const owner = dashboardOwner(req);
  if (!owner) {
    return NextResponse.json({ detail: "Geçersiz veya eksik panel anahtarı." }, { status: 401 });
  }
  return withOwner(owner, async () => {
    let body: {
      url?: string;
      target_price?: number | null;
      target_drop_percent?: number | null;
      target_text?: string | null;
    };
    try {
      body = await req.json();
    } catch {
      return NextResponse.json({ detail: "Geçersiz JSON." }, { status: 400 });
    }
    const result = await addProductFromRequest({
      url: body.url ?? "",
      target_price: body.target_price,
      target_drop_percent: body.target_drop_percent,
      target_text: body.target_text,
    });
    if (typeof result === "string") {
      return NextResponse.json({ detail: result }, { status: 400 });
    }
    return NextResponse.json({
      ...productToDict(result.product),
      scrape_warning: result.scrape_warning ?? null,
    });
  });
}
