import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { Database } from "bun:sqlite";
import { rmSync } from "node:fs";

const testDbPath = "./test-billing.db";
const baseEnv = {
  ...process.env,
  DATABASE_URL: testDbPath,
  INVOICE_OUTPUT_DIR: "test-invoices",
};

function runCli(args: string[]) {
  return Bun.spawnSync({
    cmd: ["bun", "run", "src/cli.ts", ...args],
    cwd: process.cwd(),
    env: baseEnv,
    stdout: "pipe",
    stderr: "pipe",
  });
}

function decode(output: Uint8Array) {
  return new TextDecoder().decode(output);
}

function resetDb() {
  rmSync(testDbPath, { force: true });
  rmSync(`${testDbPath}-shm`, { force: true });
  rmSync(`${testDbPath}-wal`, { force: true });
}

function migrateDb() {
  const result = Bun.spawnSync({
    cmd: ["bun", "run", "db:migrate"],
    cwd: process.cwd(),
    env: baseEnv,
    stdout: "pipe",
    stderr: "pipe",
  });
  expect(result.exitCode).toBe(0);
}

describe("billing CLI", () => {
  beforeAll(() => {
    resetDb();
  });

  afterAll(() => {
    resetDb();
    rmSync("test-invoices", { recursive: true, force: true });
  });

  beforeEach(() => {
    resetDb();
    migrateDb();
  });

  test("config:init creates config and companies", () => {
    const init = runCli([
      "config:init",
      "--issuer-name",
      "Lucas Dalan LTDA",
      "--issuer-email",
      "issuer@example.com",
      "--issuer-address",
      "Rua A 10\\nSao Paulo",
      "--client-name",
      "Crewfare LLC",
      "--client-address",
      "Edgewater ct\\nWeston",
      "--service-description",
      "Software Development",
      "--amount",
      "1125",
      "--currency",
      "USD",
      "--next-invoice-number",
      "9",
    ]);

    expect(init.exitCode).toBe(0);

    const sqlite = new Database(testDbPath, { readonly: true });
    const config = sqlite
      .query("select next_invoice_number as nextInvoiceNumber from billing_config limit 1")
      .get() as { nextInvoiceNumber: number } | null;
    const companies = sqlite.query("select count(*) as count from company").get() as {
      count: number;
    };
    sqlite.close();

    expect(config?.nextInvoiceNumber).toBe(9);
    expect(companies.count).toBe(2);
  });

  test("run --dry-run does not create invoices or snapshots", () => {
    const init = runCli([
      "config:init",
      "--issuer-name",
      "Lucas Dalan LTDA",
      "--issuer-email",
      "issuer@example.com",
      "--issuer-address",
      "Rua A 10\\nSao Paulo",
      "--client-name",
      "Crewfare LLC",
      "--client-address",
      "Edgewater ct\\nWeston",
      "--service-description",
      "Software Development",
      "--amount",
      "1125",
      "--currency",
      "USD",
      "--next-invoice-number",
      "9",
    ]);
    expect(init.exitCode).toBe(0);

    const run = runCli(["run", "--force", "--dry-run"]);
    expect(run.exitCode).toBe(0);
    expect(decode(run.stdout)).toContain("[dry-run]");

    const sqlite = new Database(testDbPath, { readonly: true });
    const invoices = sqlite.query("select count(*) as count from invoice").get() as {
      count: number;
    };
    const snapshots = sqlite
      .query("select count(*) as count from company_snapshot")
      .get() as { count: number };
    sqlite.close();

    expect(invoices.count).toBe(0);
    expect(snapshots.count).toBe(0);
  });

  test("invoice:retry fails with clear message when invoice is missing", () => {
    const retry = runCli(["invoice:retry", "999"]);
    const combined = `${decode(retry.stdout)}${decode(retry.stderr)}`;

    expect(retry.exitCode).toBe(1);
    expect(combined).toContain("Invoice 999 not found");
  });

  test("invoice:mark-paid updates invoice status and payment reference", () => {
    const sqlite = new Database(testDbPath);
    sqlite.exec(`
      insert into company (name, email, address, tax_id, created_at, updated_at)
      values ('Issuer', 'issuer@example.com', 'Address 1', null, datetime('now'), datetime('now'));
    `);
    sqlite.exec(`
      insert into company (name, email, address, tax_id, created_at, updated_at)
      values ('Client', null, 'Address 2', null, datetime('now'), datetime('now'));
    `);
    sqlite.exec(`
      insert into company_snapshot (company_id, name, email, address, tax_id, created_at)
      values (1, 'Issuer', 'issuer@example.com', 'Address 1', null, datetime('now'));
    `);
    sqlite.exec(`
      insert into company_snapshot (company_id, name, email, address, tax_id, created_at)
      values (2, 'Client', null, 'Address 2', null, datetime('now'));
    `);
    sqlite.exec(`
      insert into invoice (
        invoice_number, issue_date, billing_day, reference_period, amount,
        from_company_snapshot_id, to_company_snapshot_id, service_description,
        status, created_at
      ) values (
        9, '2026-02-20', 20, '2026-02-20', 1125,
        1, 2, 'Software Development',
        'sent', datetime('now')
      );
    `);
    sqlite.close();

    const mark = runCli(["invoice:mark-paid", "9", "--reference", "higlobe-123"]);
    expect(mark.exitCode).toBe(0);

    const checkDb = new Database(testDbPath, { readonly: true });
    const updated = checkDb
      .query(
        "select status, payment_reference as paymentReference, paid_at as paidAt from invoice where invoice_number = 9",
      )
      .get() as {
      status: string;
      paymentReference: string | null;
      paidAt: string | null;
    };
    checkDb.close();

    expect(updated.status).toBe("paid");
    expect(updated.paymentReference).toBe("higlobe-123");
    expect(updated.paidAt).not.toBeNull();
  });
});
