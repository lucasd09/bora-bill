import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";
import { company } from "./company.schema";

export const companySnapshot = sqliteTable("company_snapshot", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  companyId: integer("company_id")
    .notNull()
    .references(() => company.id),
  name: text("name").notNull(),
  email: text("email"),
  address: text("address").notNull(),
  taxId: text("tax_id"),
  createdAt: text("created_at").notNull(),
});
