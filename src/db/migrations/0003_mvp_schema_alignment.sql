PRAGMA foreign_keys = OFF;
--> statement-breakpoint

INSERT INTO `company` (`name`, `email`, `address`, `tax_id`, `created_at`, `updated_at`)
SELECT
  bc.`company_name`,
  bc.`company_email`,
  bc.`company_address`,
  bc.`tax_id`,
  datetime('now'),
  datetime('now')
FROM `billing_config` bc
WHERE bc.`issuer_company_id` IS NULL
  AND bc.`company_name` IS NOT NULL
  AND bc.`company_address` IS NOT NULL;
--> statement-breakpoint
UPDATE `billing_config`
SET `issuer_company_id` = (
  SELECT c.`id`
  FROM `company` c
  WHERE c.`name` = `billing_config`.`company_name`
    AND IFNULL(c.`email`, '') = IFNULL(`billing_config`.`company_email`, '')
    AND c.`address` = `billing_config`.`company_address`
    AND IFNULL(c.`tax_id`, '') = IFNULL(`billing_config`.`tax_id`, '')
  ORDER BY c.`id` DESC
  LIMIT 1
)
WHERE `issuer_company_id` IS NULL;
--> statement-breakpoint

INSERT INTO `company` (`name`, `email`, `address`, `tax_id`, `created_at`, `updated_at`)
SELECT
  bc.`billed_to_name`,
  NULL,
  bc.`billed_to_address`,
  NULL,
  datetime('now'),
  datetime('now')
FROM `billing_config` bc
WHERE bc.`client_company_id` IS NULL
  AND bc.`billed_to_name` IS NOT NULL
  AND bc.`billed_to_address` IS NOT NULL;
--> statement-breakpoint
UPDATE `billing_config`
SET `client_company_id` = (
  SELECT c.`id`
  FROM `company` c
  WHERE c.`name` = `billing_config`.`billed_to_name`
    AND c.`address` = `billing_config`.`billed_to_address`
  ORDER BY c.`id` DESC
  LIMIT 1
)
WHERE `client_company_id` IS NULL;
--> statement-breakpoint

INSERT INTO `company_snapshot` (`company_id`, `name`, `email`, `address`, `tax_id`, `created_at`)
SELECT c.`id`, c.`name`, c.`email`, c.`address`, c.`tax_id`, datetime('now')
FROM `company` c
WHERE NOT EXISTS (
  SELECT 1
  FROM `company_snapshot` cs
  WHERE cs.`company_id` = c.`id`
);
--> statement-breakpoint

UPDATE `invoice`
SET `from_company_snapshot_id` = (
  SELECT cs.`id`
  FROM `company_snapshot` cs
  JOIN `billing_config` bc ON bc.`issuer_company_id` = cs.`company_id`
  ORDER BY cs.`id` DESC
  LIMIT 1
)
WHERE `from_company_snapshot_id` IS NULL;
--> statement-breakpoint
UPDATE `invoice`
SET `to_company_snapshot_id` = (
  SELECT cs.`id`
  FROM `company_snapshot` cs
  JOIN `billing_config` bc ON bc.`client_company_id` = cs.`company_id`
  ORDER BY cs.`id` DESC
  LIMIT 1
)
WHERE `to_company_snapshot_id` IS NULL;
--> statement-breakpoint
UPDATE `invoice`
SET `service_description` = (
  SELECT bc.`service_description`
  FROM `billing_config` bc
  LIMIT 1
)
WHERE `service_description` IS NULL;
--> statement-breakpoint

ALTER TABLE `billing_config` RENAME TO `billing_config_legacy`;
--> statement-breakpoint
CREATE TABLE `billing_config` (
  `id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
  `issuer_company_id` integer NOT NULL REFERENCES `company`(`id`) ON UPDATE no action ON DELETE no action,
  `client_company_id` integer NOT NULL REFERENCES `company`(`id`) ON UPDATE no action ON DELETE no action,
  `service_description` text NOT NULL,
  `amount` real NOT NULL,
  `currency` text NOT NULL,
  `next_invoice_number` integer NOT NULL
);
--> statement-breakpoint
INSERT INTO `billing_config` (`id`, `issuer_company_id`, `client_company_id`, `service_description`, `amount`, `currency`, `next_invoice_number`)
SELECT
  bcl.`id`,
  bcl.`issuer_company_id`,
  bcl.`client_company_id`,
  COALESCE(bcl.`service_description`, 'Professional services'),
  bcl.`amount`,
  bcl.`currency`,
  bcl.`next_invoice_number`
FROM `billing_config_legacy` bcl
WHERE bcl.`issuer_company_id` IS NOT NULL
  AND bcl.`client_company_id` IS NOT NULL;
--> statement-breakpoint
DROP TABLE `billing_config_legacy`;
--> statement-breakpoint

ALTER TABLE `invoice` RENAME TO `invoice_legacy`;
--> statement-breakpoint
CREATE TABLE `invoice` (
  `id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
  `invoice_number` integer NOT NULL,
  `issue_date` text NOT NULL,
  `billing_day` integer NOT NULL,
  `reference_period` text NOT NULL,
  `amount` real NOT NULL,
  `from_company_snapshot_id` integer NOT NULL REFERENCES `company_snapshot`(`id`) ON UPDATE no action ON DELETE no action,
  `to_company_snapshot_id` integer NOT NULL REFERENCES `company_snapshot`(`id`) ON UPDATE no action ON DELETE no action,
  `service_description` text NOT NULL,
  `status` text NOT NULL,
  `pdf_path` text,
  `sent_at` text,
  `paid_at` text,
  `payment_reference` text,
  `error_message` text,
  `created_at` text NOT NULL
);
--> statement-breakpoint
INSERT INTO `invoice` (
  `id`,
  `invoice_number`,
  `issue_date`,
  `billing_day`,
  `reference_period`,
  `amount`,
  `from_company_snapshot_id`,
  `to_company_snapshot_id`,
  `service_description`,
  `status`,
  `pdf_path`,
  `sent_at`,
  `paid_at`,
  `payment_reference`,
  `error_message`,
  `created_at`
)
SELECT
  il.`id`,
  il.`invoice_number`,
  il.`issue_date`,
  il.`billing_day`,
  il.`reference_period`,
  il.`amount`,
  il.`from_company_snapshot_id`,
  il.`to_company_snapshot_id`,
  COALESCE(il.`service_description`, 'Professional services'),
  il.`status`,
  il.`pdf_path`,
  il.`sent_at`,
  il.`paid_at`,
  il.`payment_reference`,
  il.`error_message`,
  il.`created_at`
FROM `invoice_legacy` il
WHERE il.`from_company_snapshot_id` IS NOT NULL
  AND il.`to_company_snapshot_id` IS NOT NULL;
--> statement-breakpoint
DROP TABLE `invoice_legacy`;
--> statement-breakpoint
CREATE UNIQUE INDEX `invoice_invoice_number_unique` ON `invoice` (`invoice_number`);
--> statement-breakpoint
CREATE UNIQUE INDEX `invoice_issue_date_billing_day_idx` ON `invoice` (`issue_date`, `billing_day`);
--> statement-breakpoint

PRAGMA foreign_keys = ON;