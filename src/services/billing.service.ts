import { db } from "../db/client";
import {
  invoice,
  billingConfig,
  company,
  companySnapshot,
} from "../db/schemas";
import { eq, and, desc } from "drizzle-orm";
import { generateInvoicePdf } from "./invoice.service";
import { sendInvoiceEmail, sendFailureAlert } from "./email.service";
import { unlink } from "node:fs/promises";

const BILLING_DAYS = [5, 20];

type RunBillingOptions = {
  date?: Date;
  force?: boolean;
  dryRun?: boolean;
};

type CompanyInput = {
  name: string;
  email?: string;
  address: string;
  taxId?: string;
};

type InitBillingConfigInput = {
  issuerCompany: CompanyInput;
  clientCompany: CompanyInput;
  amount: number;
  currency: string;
  nextInvoiceNumber: number;
  serviceDescription: string;
};

function toIsoDate(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function parseDateInput(date: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  const parsed = new Date(`${date}T12:00:00`);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function snapshotToInvoiceParty(snapshot: {
  name: string;
  email: string | null;
  address: string;
  taxId: string | null;
}) {
  return {
    name: snapshot.name,
    email: snapshot.email,
    address: snapshot.address,
    taxId: snapshot.taxId,
  };
}

async function createCompanySnapshot(companyId: number) {
  const current = await db.select().from(company).where(eq(company.id, companyId)).get();
  if (!current) throw new Error(`Company ${companyId} not found`);

  const snapshotPayload = {
    companyId: current.id,
    name: current.name,
    email: current.email,
    address: current.address,
    taxId: current.taxId,
    createdAt: new Date().toISOString(),
  } as const;

  const inserted = await db.insert(companySnapshot).values(snapshotPayload).returning().get();
  return inserted;
}

export async function initBillingConfig(input: InitBillingConfigInput) {
  const nowIso = new Date().toISOString();
  const existing = await db.select().from(billingConfig).get();

  await db.transaction(async (tx) => {
    if (existing) {
      await tx
        .update(company)
        .set({
          name: input.issuerCompany.name,
          email: input.issuerCompany.email ?? null,
          address: input.issuerCompany.address,
          taxId: input.issuerCompany.taxId ?? null,
          updatedAt: nowIso,
        })
        .where(eq(company.id, existing.issuerCompanyId));

      await tx
        .update(company)
        .set({
          name: input.clientCompany.name,
          email: input.clientCompany.email ?? null,
          address: input.clientCompany.address,
          taxId: input.clientCompany.taxId ?? null,
          updatedAt: nowIso,
        })
        .where(eq(company.id, existing.clientCompanyId));

      await tx
        .update(billingConfig)
        .set({
          serviceDescription: input.serviceDescription,
          amount: input.amount,
          currency: input.currency,
          nextInvoiceNumber: input.nextInvoiceNumber,
        })
        .where(eq(billingConfig.id, existing.id));
      return;
    }

    const issuer = await tx
      .insert(company)
      .values({
        name: input.issuerCompany.name,
        email: input.issuerCompany.email ?? null,
        address: input.issuerCompany.address,
        taxId: input.issuerCompany.taxId ?? null,
        createdAt: nowIso,
        updatedAt: nowIso,
      })
      .returning()
      .get();

    const client = await tx
      .insert(company)
      .values({
        name: input.clientCompany.name,
        email: input.clientCompany.email ?? null,
        address: input.clientCompany.address,
        taxId: input.clientCompany.taxId ?? null,
        createdAt: nowIso,
        updatedAt: nowIso,
      })
      .returning()
      .get();

    await tx.insert(billingConfig).values({
      issuerCompanyId: issuer.id,
      clientCompanyId: client.id,
      serviceDescription: input.serviceDescription,
      amount: input.amount,
      currency: input.currency,
      nextInvoiceNumber: input.nextInvoiceNumber,
    });
  });
}

export async function getBillingConfig() {
  return db.select().from(billingConfig).get();
}

export async function listInvoices(limit = 20) {
  return db.select().from(invoice).orderBy(desc(invoice.id)).limit(limit).all();
}

export async function markInvoicePaid(
  invoiceNumber: number,
  paymentReference?: string,
) {
  await db
    .update(invoice)
    .set({
      status: "paid",
      paidAt: new Date().toISOString(),
      paymentReference: paymentReference ?? null,
      errorMessage: null,
    })
    .where(eq(invoice.invoiceNumber, invoiceNumber));
}

export async function retryInvoice(target: string) {
  const asNumber = Number(target);
  if (!Number.isNaN(asNumber) && Number.isInteger(asNumber)) {
    const existing = await db
      .select()
      .from(invoice)
      .where(eq(invoice.invoiceNumber, asNumber))
      .get();
    if (!existing) throw new Error(`Invoice ${asNumber} not found`);
    const date = parseDateInput(existing.issueDate);
    if (!date)
      throw new Error(`Invalid issue date in DB: ${existing.issueDate}`);
    await runBillingCycle({ date, force: true });
    return;
  }

  const date = parseDateInput(target);
  if (!date) {
    throw new Error(
      "Retry target must be an invoice number or date in YYYY-MM-DD.",
    );
  }
  await runBillingCycle({ date, force: true });
}

export async function runBillingCycle(options: RunBillingOptions = {}) {
  const today = options.date ?? new Date();
  const day = today.getDate();

  if (!options.force && !BILLING_DAYS.includes(day)) {
    console.log("Not a billing day.");
    return;
  }

  const todayStr = toIsoDate(today);
  const nowIso = new Date().toISOString();
  const existing = await db
    .select()
    .from(invoice)
    .where(and(eq(invoice.issueDate, todayStr), eq(invoice.billingDay, day)))
    .get();

  if (existing?.status === "sent" || existing?.status === "paid") {
    console.log(`Invoice already ${existing.status} for ${todayStr}.`);
    return;
  }

  const config = await db.select().from(billingConfig).get();
  if (!config)
    throw new Error("Missing billing config. Run config:init first.");

  const issuer = await db
    .select()
    .from(company)
    .where(eq(company.id, config.issuerCompanyId))
    .get();
  const client = await db
    .select()
    .from(company)
    .where(eq(company.id, config.clientCompanyId))
    .get();
  if (!issuer || !client) {
    throw new Error("Billing config references missing company records.");
  }

  const invoiceNumber = existing?.invoiceNumber ?? config.nextInvoiceNumber;
  if (options.dryRun) {
    const mode = existing ? "retry existing" : "create new";
    console.log(
      `[dry-run] Would ${mode} invoice #${invoiceNumber} for ${todayStr}.`,
    );
    return;
  }

  let fromSnapshot = existing?.fromCompanySnapshotId
    ? await db
        .select()
        .from(companySnapshot)
        .where(eq(companySnapshot.id, existing.fromCompanySnapshotId))
        .get()
    : null;
  let toSnapshot = existing?.toCompanySnapshotId
    ? await db
        .select()
        .from(companySnapshot)
        .where(eq(companySnapshot.id, existing.toCompanySnapshotId))
        .get()
    : null;

  if (!fromSnapshot || !toSnapshot) {
    fromSnapshot = await createCompanySnapshot(issuer.id);
    toSnapshot = await createCompanySnapshot(client.id);
  }

  const invoiceAmount = existing?.amount ?? config.amount;
  const invoiceServiceDescription =
    existing?.serviceDescription ?? config.serviceDescription;

  const pdfPath =
    existing?.pdfPath ??
    (await generateInvoicePdf({
      invoiceNumber,
      amount: invoiceAmount,
      fromCompany: snapshotToInvoiceParty(fromSnapshot),
      toCompany: snapshotToInvoiceParty(toSnapshot),
      serviceDescription: invoiceServiceDescription,
      currency: config.currency,
      issueDate: todayStr,
      referencePeriod: todayStr,
    }));

  const createdNewInvoice = !existing;

  try {
    await db.transaction(async (tx) => {
      if (createdNewInvoice) {
        await tx.insert(invoice).values({
          invoiceNumber,
          issueDate: todayStr,
          billingDay: day,
          referencePeriod: todayStr,
          amount: invoiceAmount,
          fromCompanySnapshotId: fromSnapshot.id,
          toCompanySnapshotId: toSnapshot.id,
          serviceDescription: invoiceServiceDescription,
          status: "generated",
          pdfPath,
          createdAt: nowIso,
        });
      } else {
        await tx
          .update(invoice)
          .set({
            status: "generated",
            pdfPath,
            fromCompanySnapshotId: fromSnapshot.id,
            toCompanySnapshotId: toSnapshot.id,
            serviceDescription: invoiceServiceDescription,
            errorMessage: null,
          })
          .where(
            and(eq(invoice.issueDate, todayStr), eq(invoice.billingDay, day)),
          );
      }
    });

    await sendInvoiceEmail(pdfPath, invoiceNumber, todayStr);

    await db.transaction(async (tx) => {
      await tx
        .update(invoice)
        .set({
          status: "sent",
          sentAt: new Date().toISOString(),
          errorMessage: null,
        })
        .where(
          and(eq(invoice.issueDate, todayStr), eq(invoice.billingDay, day)),
        );

      if (createdNewInvoice) {
        await tx
          .update(billingConfig)
          .set({ nextInvoiceNumber: invoiceNumber + 1 })
          .where(eq(billingConfig.id, config.id));
      }
    });

    console.log(`Invoice #${invoiceNumber} sent successfully for ${todayStr}.`);
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Unknown billing error";

    await db
      .update(invoice)
      .set({
        status: "failed",
        errorMessage: message,
      })
      .where(and(eq(invoice.issueDate, todayStr), eq(invoice.billingDay, day)));

    const alertMessage = `Failed to send invoice #${invoiceNumber} for ${todayStr}: ${message}`;
    await sendFailureAlert(alertMessage);
    console.error(
      `${alertMessage}. Retry with: bun run billing invoice:retry ${invoiceNumber}`,
    );

    const persisted = await db
      .select({ id: invoice.id })
      .from(invoice)
      .where(and(eq(invoice.issueDate, todayStr), eq(invoice.billingDay, day)))
      .get();

    if (!persisted && createdNewInvoice) {
      await unlink(pdfPath).catch(() => undefined);
    }

    throw error;
  }
}
