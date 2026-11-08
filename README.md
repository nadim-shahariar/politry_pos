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

## Office LAN access from a Mac

1. On the Windows server, close the old software server console and run `git pull origin main`.
2. Double-click **Start-LAN.bat** in the project folder. It shares the production build cache with the local launcher, creates a per-PC HTTPS certificate, and requests Windows administrator approval for a firewall rule. The rule allows TCP 3000 only on Private networks from the local subnet. Set the trusted office network to **Private** in Windows Settings if necessary.
3. The launcher prints the HTTPS address, for example **https://192.168.1.12:3000**. HTTP on that port is no longer supported in LAN mode. Other clients must be on the same reachable office network; guest Wi-Fi/client isolation can prevent access.
4. Copy only `MMali-LAN.cer` from the Windows project folder to the Mac through a trusted channel. In **Keychain Access**, import it into the login keychain, open the certificate, expand **Trust**, set **When using this certificate** to **Always Trust**, and authenticate. Reopen Chrome and use the printed HTTPS address. Import/trust the same public certificate on the Windows browser as well if using that browser. Do not share `.client-runtime/lan/server.pfx` or its password file.
5. A changed IP address or expiring certificate causes regeneration; re-import the new public certificate on each client. Reserve the Windows PC's LAN address in the router for stability. Keep the server console open.

`Start-Software.bat` remains the local-only HTTP option. Both launchers use port 3000, so stop one before starting the other. LAN mode keeps production HTTPS login and Secure cookies; it does not enable plain HTTP login for remote clients.

References: [Next.js custom server](https://nextjs.org/docs/pages/guides/custom-server), [Microsoft certificate creation](https://learn.microsoft.com/en-us/powershell/module/pki/new-selfsignedcertificate).
