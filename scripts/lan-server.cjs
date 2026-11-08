'use strict';
// HTTPS is terminated here so login keeps Secure cookies on LAN connections.
const fs = require('node:fs');
const path = require('node:path');
const https = require('node:https');
const { loadEnvConfig } = require('@next/env');
const root = path.resolve(__dirname, '..');
process.env.NODE_ENV = 'production';
loadEnvConfig(root, false);
process.env.LOCAL_CLIENT_MODE = '0';
process.env.LAN_CLIENT_MODE = '1';
const next = require('next');
async function main() {
  const certificateFolder = path.join(root, '.client-runtime', 'lan');
  const server = https.createServer({
    pfx: fs.readFileSync(path.join(certificateFolder, 'server.pfx')),
    passphrase: fs.readFileSync(path.join(certificateFolder, 'pfx-password.txt'), 'utf8').trim(),
    minVersion: 'TLSv1.2',
  });
  const app = next({ dev: false, dir: root, hostname: '0.0.0.0', port: 3000, httpServer: server });
  await app.prepare();
  const handle = app.getRequestHandler();
  server.on('request', (req, res) => { Promise.resolve(handle(req, res)).catch((error) => { console.error(error); if (!res.headersSent) res.statusCode = 500; res.end(); }); });
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(3000, '0.0.0.0', resolve); });
  console.log('LAN HTTPS server ready on port 3000. Use https://, not http://.');
  let stopping = false;
  const stop = () => { if (stopping) return; stopping = true; server.close(); app.close().finally(() => process.exit(0)); setTimeout(() => process.exit(0), 5000).unref(); };
  process.on('SIGINT', stop); process.on('SIGTERM', stop);
}
main().catch((error) => { console.error(error.message); process.exitCode = 1; });
