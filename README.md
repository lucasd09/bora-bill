# bora-bill

To install dependencies:

```bash
bun install
```

Create a `.env` file (based on `.env.example`) with SMTP and billing addresses.

Initialize database schema:

```bash
bun run db:generate
bun run db:migrate
```

Use a custom DB file when needed:

```bash
DATABASE_URL=./bora.db bun run db:migrate
DATABASE_URL=./bora.db bun run billing:run
```

Initialize billing config (`--next-invoice-number` defaults to `9`):

```bash
bun run billing config:init \
  --issuer-name "LUCAS VELA MORENO DALAN LTDA" \
  --issuer-email "you@company.com" \
  --issuer-address "Rua Laudivar Frasson, 119, Parque Real\nGarça, São Paulo, Brazil\n17406008" \
  --client-name "Crewfare LLC" \
  --client-address "2678 Edgewater ct\nWeston, FL, USA\n33332" \
  --service-description "Software Development" \
  --amount 1125 \
  --currency USD \
  --next-invoice-number 9
```

Run billing cycle:

```bash
bun run billing:run
```

Useful commands:

```bash
# Show config
bun run billing config:show

# List invoices
bun run billing invoice:list --limit 20

# Retry failed/generated invoice
bun run billing invoice:retry 123
# or
bun run billing invoice:retry 2026-02-20

# Mark as paid manually (HiGlobe reconciliation)
bun run billing invoice:mark-paid 123 --reference "higlobe-transfer-id"
```

Schedule execution (cron example):

```bash
0 9 5,20 * * cd /home/dalan/projetos/bora-bill && /usr/bin/bun run billing:run >> /home/dalan/projetos/bora-bill/billing.log 2>&1
```

Failure fallback in MVP:

- Failed sends are marked as `failed` for that specific billing day and include an error message.
- The CLI prints an explicit retry command.
- Optional alert email can be sent to `ALERT_EMAIL`.
