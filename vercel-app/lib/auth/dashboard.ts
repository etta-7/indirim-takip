import { withOwner } from "../owner";
import { getDashboardToken } from "../env";
import { NextRequest } from "next/server";

export function extractDashboardToken(req: NextRequest): string | null {
  const header = req.headers.get("X-Dashboard-Token")?.trim();
  if (header) return header;
  const auth = req.headers.get("Authorization")?.trim();
  if (auth?.toLowerCase().startsWith("bearer ")) return auth.slice(7).trim();
  const cookie = req.cookies.get("dashboard_token")?.value?.trim();
  if (cookie) return cookie;
  return null;
}

export function dashboardOwner(req: NextRequest): 1 | 2 | null {
  const token = extractDashboardToken(req);
  if (!token) return null;
  try {
    if (token === getDashboardToken()) return 1;
    if (token === process.env.DASHBOARD_TOKEN_2?.trim()) return 2;
  } catch {
    return null;
  }
  return null;
}

export function requireDashboardToken(req: NextRequest): boolean {
  return dashboardOwner(req) !== null;
}

export { withOwner };
