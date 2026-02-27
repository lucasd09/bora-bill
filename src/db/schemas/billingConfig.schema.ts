import { integer, real, sqliteTable, text } from "drizzle-orm/sqlite-core";
import { company } from "./company.schema";

export const billingConfig = sqliteTable("billing_config", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  issuerCompanyId: integer("issuer_company_id")
    .notNull()
    .references(() => company.id),
  clientCompanyId: integer("client_company_id")
    .notNull()
    .references(() => company.id),
  serviceDescription: text("service_description").notNull(),
  amount: real("amount").notNull(),
  currency: text("currency").notNull(),
  nextInvoiceNumber: integer("next_invoice_number").notNull(),
});
