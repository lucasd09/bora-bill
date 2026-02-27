import { Command } from "commander";
import "dotenv/config";
import {
  runBillingCycle,
  initBillingConfig,
  getBillingConfig,
  listInvoices,
  markInvoicePaid,
  retryInvoice,
} from "./services/billing.service";

const program = new Command();

program.name("bora-bill");

program
  .command("run")
  .option("--force", "ignore billing day validation")
  .option("--dry-run", "preview action without sending email")
  .action(async (opts: { force?: boolean; dryRun?: boolean }) => {
    await runBillingCycle({ force: opts.force, dryRun: opts.dryRun });
  });

program
  .command("config:init")
  .requiredOption("--issuer-name <name>")
  .requiredOption("--issuer-email <email>")
  .requiredOption("--issuer-address <address>")
  .option("--issuer-tax-id <taxId>")
  .requiredOption("--client-name <name>")
  .requiredOption("--client-address <address>")
  .option("--client-email <email>")
  .option("--client-tax-id <taxId>")
  .requiredOption("--service-description <description>")
  .requiredOption("--amount <amount>")
  .requiredOption("--currency <currency>")
  .option("--next-invoice-number <number>", "default starts at 9", "9")
  .action(async (opts) => {
    await initBillingConfig({
      issuerCompany: {
        name: opts.issuerName as string,
        email: opts.issuerEmail as string,
        address: opts.issuerAddress as string,
        taxId: opts.issuerTaxId as string | undefined,
      },
      clientCompany: {
        name: opts.clientName as string,
        email: opts.clientEmail as string | undefined,
        address: opts.clientAddress as string,
        taxId: opts.clientTaxId as string | undefined,
      },
      serviceDescription: opts.serviceDescription as string,
      amount: Number(opts.amount),
      currency: opts.currency as string,
      nextInvoiceNumber: Number(opts.nextInvoiceNumber),
    });
    console.log("Billing config initialized.");
  });

program.command("config:show").action(async () => {
  const config = await getBillingConfig();
  console.log(config ?? "No billing config found.");
});

program
  .command("invoice:list")
  .option("--limit <number>", "number of invoices to list", "20")
  .action(async (opts) => {
    const rows = await listInvoices(Number(opts.limit));
    console.table(rows);
  });

program
  .command("invoice:mark-paid")
  .argument("<invoiceNumber>")
  .option("--reference <paymentReference>")
  .action(async (invoiceNumber: string, opts: { reference?: string }) => {
    await markInvoicePaid(Number(invoiceNumber), opts.reference);
    console.log(`Invoice #${invoiceNumber} marked as paid.`);
  });

program
  .command("invoice:retry")
  .argument("<invoiceNumberOrDate>")
  .action(async (target: string) => {
    await retryInvoice(target);
  });

program.parseAsync().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
