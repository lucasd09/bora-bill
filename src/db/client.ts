import { Database } from "bun:sqlite";
import { drizzle } from "drizzle-orm/bun-sqlite";

const sqlite = new Database(process.env.DATABASE_URL ?? "bora.db");
sqlite.run("PRAGMA journal_mode = WAL;");

export const db = drizzle(sqlite);
