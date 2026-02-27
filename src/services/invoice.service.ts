import { mkdir } from "node:fs/promises";
import path from "node:path";
import puppeteer from "puppeteer";

type GenerateInvoicePdfInput = {
  invoiceNumber: number;
  amount: number;
  fromCompany: {
    name: string;
    email?: string | null;
    address: string;
    taxId?: string | null;
  };
  toCompany: {
    name: string;
    email?: string | null;
    address: string;
    taxId?: string | null;
  };
  serviceDescription: string;
  currency: string;
  issueDate: string;
  referencePeriod: string;
};

function formatAmount(amount: number, currency: string): string {
  try {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency,
      minimumFractionDigits: 2,
    }).format(amount);
  } catch {
    return `${currency} ${amount.toFixed(2)}`;
  }
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

function multiline(value: string): string {
  return escapeHtml(value).replaceAll("\n", "<br>");
}

function formatHumanDate(issueDate: string): string {
  const parsed = new Date(`${issueDate}T12:00:00`);
  if (Number.isNaN(parsed.getTime())) return issueDate;
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(parsed);
}

function buildInvoiceHtml(input: GenerateInvoicePdfInput): string {
  const amount = formatAmount(input.amount, input.currency);
  return `<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <title>Invoice #${input.invoiceNumber}</title>
    <style>
      body { font-family: Arial, sans-serif; color: #222; margin: 28px; }
      .headerTitle { font-size: 28px; font-weight: 700; letter-spacing: 0.4px; margin-bottom: 4px; }
      .issued { color: #777; margin-bottom: 24px; }
      .invoiceWord { font-size: 24px; font-weight: 700; letter-spacing: 1px; margin-bottom: 18px; }
      .parties { display: flex; gap: 48px; margin-bottom: 24px; }
      .party { flex: 1; }
      .partyTitle { font-size: 11px; letter-spacing: 3px; color: #777; margin-bottom: 8px; font-weight: 700; }
      .partyName { font-weight: 700; margin-bottom: 6px; }
      .partyInfo { line-height: 1.4; }
      table { width: 100%; border-collapse: collapse; margin-top: 12px; }
      th, td { border-bottom: 1px solid #ddd; padding: 9px 6px; text-align: left; }
      th { font-size: 11px; letter-spacing: 1.8px; color: #666; font-weight: 700; }
      .right { text-align: right; }
      .total { margin-top: 14px; text-align: right; font-size: 18px; font-weight: 700; }
    </style>
  </head>
  <body>
    <div class="headerTitle">${escapeHtml(input.fromCompany.name)} #${input.invoiceNumber}</div>
    <div class="issued">Issued on ${formatHumanDate(input.issueDate)}</div>
    <div class="invoiceWord">INVOICE</div>

    <div class="parties">
      <div class="party">
        <div class="partyTitle">FROM</div>
        <div class="partyName">${escapeHtml(input.fromCompany.name)}</div>
        <div class="partyInfo">${multiline(input.fromCompany.address)}</div>
        ${input.fromCompany.email ? `<div class="partyInfo">${escapeHtml(input.fromCompany.email)}</div>` : ""}
        ${input.fromCompany.taxId ? `<div class="partyInfo">${escapeHtml(input.fromCompany.taxId)}</div>` : ""}
      </div>
      <div class="party">
        <div class="partyTitle">BILLED TO</div>
        <div class="partyName">${escapeHtml(input.toCompany.name)}</div>
        <div class="partyInfo">${multiline(input.toCompany.address)}</div>
        ${input.toCompany.email ? `<div class="partyInfo">${escapeHtml(input.toCompany.email)}</div>` : ""}
        ${input.toCompany.taxId ? `<div class="partyInfo">${escapeHtml(input.toCompany.taxId)}</div>` : ""}
      </div>
    </div>

    <table>
      <thead>
        <tr>
          <th>ITEM</th>
          <th class="right">QUANTITY</th>
          <th class="right">RATE</th>
          <th class="right">AMOUNT</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td>${escapeHtml(input.serviceDescription)}</td>
          <td class="right">1</td>
          <td class="right">${amount}</td>
          <td class="right">${amount}</td>
        </tr>
      </tbody>
    </table>

    <div class="total">Total ${amount}</div>
  </body>
</html>`;
}

export async function generateInvoicePdf(
  input: GenerateInvoicePdfInput,
): Promise<string> {
  const outDir = process.env.INVOICE_OUTPUT_DIR ?? "invoices";
  const [year, month] = input.issueDate.split("-");
  const targetDir = path.join(outDir, year ?? "unknown", month ?? "unknown");
  await mkdir(targetDir, { recursive: true });

  const filePath = path.join(targetDir, `invoice-${input.invoiceNumber}.pdf`);
  const browser = await puppeteer.launch({
    headless: true,
    args: ["--no-sandbox", "--disable-setuid-sandbox"],
  });

  try {
    const page = await browser.newPage();
    await page.setContent(buildInvoiceHtml(input), {
      waitUntil: "networkidle0",
    });
    await page.pdf({
      path: filePath,
      format: "A4",
      printBackground: true,
      margin: { top: "20px", right: "20px", bottom: "20px", left: "20px" },
    });
    return filePath;
  } finally {
    await browser.close();
  }
}
