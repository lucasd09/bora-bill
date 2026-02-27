CREATE TABLE `company` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`name` text NOT NULL,
	`email` text,
	`address` text NOT NULL,
	`tax_id` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `company_snapshot` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`company_id` integer NOT NULL,
	`name` text NOT NULL,
	`email` text,
	`address` text NOT NULL,
	`tax_id` text,
	`created_at` text NOT NULL,
	FOREIGN KEY (`company_id`) REFERENCES `company`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
ALTER TABLE `billing_config` ADD `issuer_company_id` integer REFERENCES company(id);--> statement-breakpoint
ALTER TABLE `billing_config` ADD `client_company_id` integer REFERENCES company(id);--> statement-breakpoint
ALTER TABLE `invoice` ADD `from_company_snapshot_id` integer REFERENCES company_snapshot(id);--> statement-breakpoint
ALTER TABLE `invoice` ADD `to_company_snapshot_id` integer REFERENCES company_snapshot(id);--> statement-breakpoint
ALTER TABLE `invoice` ADD `service_description` text;--> statement-breakpoint

INSERT INTO `company` (`name`, `email`, `address`, `tax_id`, `created_at`, `updated_at`)
SELECT `company_name`, `company_email`, `company_address`, `tax_id`, datetime('now'), datetime('now')
FROM `billing_config`;
--> statement-breakpoint
UPDATE `billing_config`
SET `issuer_company_id` = (
	SELECT c.id
	FROM `company` c
	WHERE c.name = `billing_config`.`company_name`
	  AND IFNULL(c.email, '') = IFNULL(`billing_config`.`company_email`, '')
	  AND c.address = `billing_config`.`company_address`
	  AND IFNULL(c.tax_id, '') = IFNULL(`billing_config`.`tax_id`, '')
	ORDER BY c.id
	LIMIT 1
);
--> statement-breakpoint

INSERT INTO `company` (`name`, `email`, `address`, `tax_id`, `created_at`, `updated_at`)
SELECT `billed_to_name`, NULL, `billed_to_address`, NULL, datetime('now'), datetime('now')
FROM `billing_config`;
--> statement-breakpoint
UPDATE `billing_config`
SET `client_company_id` = (
	SELECT c.id
	FROM `company` c
	WHERE c.name = `billing_config`.`billed_to_name`
	  AND c.address = `billing_config`.`billed_to_address`
	ORDER BY c.id DESC
	LIMIT 1
);
--> statement-breakpoint

INSERT INTO `company_snapshot` (`company_id`, `name`, `email`, `address`, `tax_id`, `created_at`)
SELECT c.id, c.name, c.email, c.address, c.tax_id, datetime('now')
FROM `company` c
JOIN `billing_config` bc ON bc.issuer_company_id = c.id
LIMIT 1;
--> statement-breakpoint
UPDATE `invoice`
SET `from_company_snapshot_id` = (
	SELECT cs.id
	FROM `company_snapshot` cs
	ORDER BY cs.id DESC
	LIMIT 1
)
WHERE `from_company_snapshot_id` IS NULL;
--> statement-breakpoint

INSERT INTO `company_snapshot` (`company_id`, `name`, `email`, `address`, `tax_id`, `created_at`)
SELECT c.id, c.name, c.email, c.address, c.tax_id, datetime('now')
FROM `company` c
JOIN `billing_config` bc ON bc.client_company_id = c.id
LIMIT 1;
--> statement-breakpoint
UPDATE `invoice`
SET `to_company_snapshot_id` = (
	SELECT cs.id
	FROM `company_snapshot` cs
	ORDER BY cs.id DESC
	LIMIT 1
)
WHERE `to_company_snapshot_id` IS NULL;
--> statement-breakpoint

UPDATE `invoice`
SET `service_description` = (
	SELECT bc.service_description
	FROM `billing_config` bc
	LIMIT 1
)
WHERE `service_description` IS NULL;