#!/usr/bin/env node
/**
 * Apply migrations/001_init.sql using POSTGRES_URL (psql-compatible connection string).
 * Requires: node 20+, POSTGRES_URL in env.
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import pg from "pg";

const __dirname = dirname(fileURLToPath(import.meta.url));
const sqlPath = join(__dirname, "..", "migrations", "001_init.sql");

if (process.argv.includes("--production-only")) {
  if (process.env.VERCEL_ENV !== "production") process.exit(0);
  const second = process.env.DASHBOARD_TOKEN_2?.trim();
  if (!second || !process.env.DASHBOARD_TOKEN?.trim() || second === process.env.DASHBOARD_TOKEN.trim()) {
    throw new Error("Two distinct panel tokens required");
  }
}

const url = process.env.POSTGRES_URL;
if (!url) {
  console.error("POSTGRES_URL is required");
  process.exit(1);
}

const sql = readFileSync(sqlPath, "utf8");
const client = new pg.Client({ connectionString: url, connectionTimeoutMillis: 15000 });

try {
  await client.connect();
  await client.query(sql);
  await client.query(readFileSync(join(__dirname, "..", "migrations", "002_owners.sql"), "utf8"));
  console.log("Migration 001 and 002 applied.");
} finally {
  await client.end();
}
