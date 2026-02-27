ALTER TABLE `billing_config` ADD `company_address` text NOT NULL;--> statement-breakpoint
ALTER TABLE `billing_config` ADD `billed_to_name` text NOT NULL;--> statement-breakpoint
ALTER TABLE `billing_config` ADD `billed_to_address` text NOT NULL;--> statement-breakpoint
ALTER TABLE `billing_config` ADD `service_description` text NOT NULL;