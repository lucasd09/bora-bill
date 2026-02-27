CREATE TABLE `billing_config` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`company_name` text NOT NULL,
	`company_email` text NOT NULL,
	`tax_id` text,
	`amount` real NOT NULL,
	`currency` text NOT NULL,
	`next_invoice_number` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `invoice` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`invoice_number` integer NOT NULL,
	`issue_date` text NOT NULL,
	`billing_day` integer NOT NULL,
	`reference_period` text NOT NULL,
	`amount` real NOT NULL,
	`status` text NOT NULL,
	`pdf_path` text,
	`sent_at` text,
	`paid_at` text,
	`payment_reference` text,
	`error_message` text,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `invoice_invoice_number_unique` ON `invoice` (`invoice_number`);--> statement-breakpoint
CREATE UNIQUE INDEX `invoice_issue_date_billing_day_idx` ON `invoice` (`issue_date`,`billing_day`);