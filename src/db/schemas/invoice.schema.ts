import {
  sqliteTable,
  text,
  integer,
  real,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";
import { companySnapshot } from "./companySnapshot.schema";

export const invoice = sqliteTable(
  "invoice",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    invoiceNumber: integer("invoice_number").notNull().unique(),
    issueDate: text("issue_date").notNull(),
    billingDay: integer("billing_day").notNull(),
    referencePeriod: text("reference_period").notNull(),
    amount: real("amount").notNull(),
    fromCompanySnapshotId: integer("from_company_snapshot_id")
      .notNull()
      .references(() => companySnapshot.id),
    toCompanySnapshotId: integer("to_company_snapshot_id")
      .notNull()
      .references(() => companySnapshot.id),
    serviceDescription: text("service_description").notNull(),
    status: text("status").notNull(),
    pdfPath: text("pdf_path"),
    sentAt: text("sent_at"),
    paidAt: text("paid_at"),
    paymentReference: text("payment_reference"),
    errorMessage: text("error_message"),
    createdAt: text("created_at").notNull(),
  },
  (table) => [
    uniqueIndex("invoice_issue_date_billing_day_idx").on(
      table.issueDate,
      table.billingDay,
    ),
  ],
);
