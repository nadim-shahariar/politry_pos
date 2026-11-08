# politry_pos

Accounting and inventory application built with Next.js, React, and Microsoft SQL Server.

## Local setup

1. Install dependencies with `npm ci`.
2. Copy `.env.example` to `.env.local` and set your database credentials and a random `AUTH_SECRET`.
3. Run `npm run dev` and open http://localhost:3000.

## Checks

```sh
npx tsc --noEmit
node tests/customer-accounts.cjs
node tests/receivable-lookup.cjs
node tests/sales-invoice-batch.cjs
npm run build
```

## Production

Run `npm run build`, then `npm start`. Serve production through HTTPS so secure login cookies work.

Keep `.env.local`, database backups, and local diagnostic files out of Git.
