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

## Windows client launcher

Keep `Start-Software.bat` in the project folder beside `package.json` and the `scripts` folder. Install Node.js LTS (20 or newer), configure `.env.local`, and double-click the BAT file. For a Desktop shortcut, create a shortcut to the BAT file; do not move the BAT out of the project.

The launcher installs dependencies on the first run or when packages/Node change, builds when source/configuration changes, and starts the production server with `npm start`. It opens Chrome, Edge, or the default browser after the app responds. Keep the server console open while using the app; Ctrl+C stops it. Database/server connectivity and valid configuration are still required.

After pulling an update, close the existing server console and launch again. The launcher does not pull Git changes or change the database schema. If another app or `npm run dev` occupies port 3000, close it first. A second click reuses an already running production app. The first launch needs internet access for npm dependencies.

The Windows launcher binds the production server to `127.0.0.1` and enables local-only HTTP login for `http://localhost:3000`. Hosted/LAN production deployments still require HTTPS. After updating the launcher, close the old server console before reopening the BAT file.
