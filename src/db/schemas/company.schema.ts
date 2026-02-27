import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

export const company = sqliteTable("company", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  name: text("name").notNull(),
  email: text("email"),
  address: text("address").notNull(),
  taxId: text("tax_id"),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
});
