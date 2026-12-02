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
node tests/sales-invoice-edit-duplicate.cjs
npm run build
```

## Production

Run `npm run build`, then `npm start`. Serve production through HTTPS so secure login cookies work.

Keep `.env.local`, database backups, and local diagnostic files out of Git.

## Invoice and ledger troubleshooting

Older databases use `(S_Inv_ID, Acc_Item_Sales_ID, Godown_ID, Status)` as the sales-detail primary key, which cannot store the same goods twice on one invoice. The batch form allocates additional invoice numbers when a customer's lines repeat that key, keeping each line's original quantity, rate, and discount. Editing an existing invoice refuses a repeated goods/store/status line with a clear message instead of showing the SQL primary-key error. Databases with a line serial/identity key group all of a customer's lines in one invoice. The entire batch commits or rolls back together.

Apply [the sales-detail line key migration](migrations/20261202_sales_detail_line_key.sql) to keep repeated goods lines on **one** invoice. It adds `Sales_Invoice_detail.Sr_No`, numbers existing lines, and changes the detail primary key to `(S_Inv_ID, Sr_No)`; financial values, headers, ledger and stock rows are not changed. Back up the database first, deploy this application build before running it (older builds do not write `Sr_No`), run it during a quiet period, and then restart the app server so cached table metadata is refreshed. The script is re-runnable and does nothing once the new key is in place.

If the customer ledger warns of extra sales postings, check the source invoice before correcting it:

```sh
node scripts/check-invoice-ledger.cjs SI26-11-0402
```

The check is read-only. After verifying the invoice's source quantities, prices, and discounts, open that existing invoice and save it to rebuild its accounting and stock postings in one transaction. This also repairs historical duplicate postings left by older edit behavior. The report displays actual ledger balances, including any unresolved extra postings; it does not silently subtract warnings. Back up the database before repairing historical accounting records.

An HTML HTTP 404 during saving means the running server did not expose the requested API route. Stop the old server, rebuild/restart from the updated project (or reopen the Windows launcher), and reload the browser. The batch and edit routes are `/api/sales-invoices/batch` and `/api/documents/salesInvoice`.

Search runs on **Find** or **Enter**. A complete invoice/voucher number uses an exact lookup and immediately returns no records if it was deleted or never existed. It does not fall back to a scan of historical text. Recent lists and general searches limit SQL query memory to avoid holding the server's memory-wait queue.

Apply [the document lookup index migration](migrations/20261111_document_lookup_indexes.sql) against the application database for ordered recent lists and voucher/detail lookups. It is safe to rerun and changes no business records. These indexes were applied to `lastone` during the November 11 repair.

Apply [the ledger sequence migration](migrations/20261201_ledger_sequence.sql) so an edited voucher keeps its place in the customer ledger. It adds a nullable `Ledger.Seq_No` column, rewrites no rows, and is safe to rerun. The customer ledger is ordered by `Voucher_Date`, then `ISNULL(Seq_No, Ledger_ID)`, then `Ledger_ID`. Legacy detail triggers assign `Ledger_ID` as `MAX(Ledger_ID) + 1`, so re-posting an existing voucher gives it new ids; the save path copies the voucher's first posting position into `Seq_No` so the entry stays where it was entered. Without the column the report falls back to `Ledger_ID` and cash voucher edits are refused rather than silently reordering. It was applied to `lastone` on December 1, 2026. Restart the server after applying it, because table metadata is cached per process.

For already-deleted invoices with orphan ledger/stock postings, or verified repeated cash voucher postings, the guarded repair tool defaults to a dry run:

```sh
node scripts/repair-document-postings.cjs SI26-11-0394 CC26-11-0129
# After reviewing the dry-run result:
node scripts/repair-document-postings.cjs SI26-11-0394 CC26-11-0129 --apply
node tests/document-posting-repair.cjs
```

The tool requires balanced orphan postings with absent headers/details, or exact repeated cash totals containing a complete copy of the current source lines. It rejects ambiguous data. Apply saves the original rows under `_work/invoice-repair-backups`, preserves source records, and rolls back unless verification passes. Re-running a completed repair changes nothing.

## Windows client launcher

Keep `Start-Software.bat` in the project folder beside `package.json` and the `scripts` folder. Install Node.js LTS (20 or newer), configure `.env.local`, and double-click the BAT file. For a Desktop shortcut, create a shortcut to the BAT file; do not move the BAT out of the project.

The launcher installs dependencies on the first run or when packages/Node change, builds when source/configuration changes, and starts the production server with `npm start`. It opens Chrome, Edge, or the default browser after the app responds. Keep the server console open while using the app; Ctrl+C stops it. Database/server connectivity and valid configuration are still required.

After pulling an update, close the existing server console and launch again. The launcher does not pull Git changes or change the database schema. If another app or `npm run dev` occupies port 3000, close it first. A second click reuses an already running production app. The first launch needs internet access for npm dependencies.

The Windows launcher binds the production server to `127.0.0.1` and enables local-only HTTP login for `http://localhost:3000`. Hosted/LAN production deployments still require HTTPS. After updating the launcher, close the old server console before reopening the BAT file.

## Office LAN access from a Mac

1. On the Windows server, close the old software server console and run `git pull origin main`.
2. Double-click **Start-LAN.bat** in the project folder. It shares the production build cache with the local launcher, creates a per-PC HTTPS certificate, and requests Windows administrator approval for a firewall rule. The rule allows TCP 3000 only on Private networks from the local subnet. Set the trusted office network to **Private** in Windows Settings if necessary.
3. The launcher prints the HTTPS address, for example **https://192.168.1.12:3000**. HTTP on that port is no longer supported in LAN mode. Other clients must be on the same reachable office network; guest Wi-Fi/client isolation can prevent access.
4. Copy only `MMali-LAN.cer` from the Windows project folder to the Mac through a trusted channel. In **Keychain Access**, import it into the login keychain, open the certificate, expand **Trust**, set **When using this certificate** to **Always Trust**, and authenticate. Reopen Chrome and use the printed HTTPS address. Import/trust the same public certificate on the Windows browser as well if using that browser. Do not share `.client-runtime/lan/server.pfx` or its password file.
5. A changed IP address or expiring certificate causes regeneration; re-import the new public certificate on each client. Reserve the Windows PC's LAN address in the router for stability. Keep the server console open.

`Start-Software.bat` remains the local-only HTTP option. Both launchers use port 3000, so stop one before starting the other. LAN mode keeps production HTTPS login and Secure cookies; it does not enable plain HTTP login for remote clients.

References: [Next.js custom server](https://nextjs.org/docs/pages/guides/custom-server), [Microsoft certificate creation](https://learn.microsoft.com/en-us/powershell/module/pki/new-selfsignedcertificate).

## Automatic LAN startup (no daily BAT file)

On the Windows PC, close existing software server consoles. Open PowerShell in `D:\politry_pos` as the Windows user who will use the app and run:

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\scripts\install-autostart.ps1
```

Approve the firewall administrator prompt if shown. Setup creates the **MMali Poultry LAN** scheduled task for the current user's sign-in, starts it now, and runs in the background without opening a browser. This requires that Windows user to sign in; it is not a boot-time service before login. The PC must remain awake. Re-import the public HTTPS certificate on the Mac if it changes. The existing HTTPS LAN address remains the same.

For errors, inspect `.client-runtime/background.log`, `.client-runtime/background-error.log` and Task Scheduler. After pulling updates, stop the task's running application before starting it again; use Task Scheduler's process tree controls rather than starting a second server. To disable future automatic launches, disable **MMali Poultry LAN** in Task Scheduler.
