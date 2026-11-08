'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const http = require('node:http');
const net = require('node:net');
const { spawn, execFileSync } = require('node:child_process');
const ROOT = path.resolve(__dirname, '..');
const URL = 'http://localhost:3000';
const STATUS = 'http://127.0.0.1:3000/api/client-status';
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function fingerprint(root, names, runtime = `${process.version}|${process.platform}|${process.arch}`) {
  const hash = crypto.createHash('sha256').update(runtime);
  function add(relative) {
    const file = path.join(root, relative);
    if (!fs.existsSync(file)) { hash.update(`missing:${relative}\0`); return; }
    const stat = fs.lstatSync(file);
    if (stat.isSymbolicLink()) throw new Error(`Use regular project files instead of links: ${relative}`);
    if (stat.isDirectory()) {
      for (const name of fs.readdirSync(file).sort()) add(path.join(relative, name));
    } else if (stat.isFile()) hash.update(relative).update('\0').update(fs.readFileSync(file)).update('\0');
  }
  [...names].sort().forEach(add);
  return hash.digest('hex');
}
function resolveNpm() {
  const candidates = [path.join(path.dirname(process.execPath), 'node_modules/npm/bin/npm-cli.js')];
  if (process.env.npm_execpath) candidates.push(process.env.npm_execpath);
  try {
    const located = execFileSync(process.platform === 'win32' ? 'where.exe' : 'which', [process.platform === 'win32' ? 'npm.cmd' : 'npm'], { encoding: 'utf8', windowsHide: true });
    for (const item of located.trim().split(/\r?\n/)) {
      candidates.push(path.join(path.dirname(item), 'node_modules/npm/bin/npm-cli.js'));
      candidates.push(fs.realpathSync(item));
    }
  } catch {}
  const found = candidates.find((candidate) => /npm-cli\.js$/i.test(candidate) && fs.existsSync(candidate));
  if (!found) throw new Error('npm was not found. Install the full Node.js LTS package, including npm.');
  return found;
}
function isReady(statusURL = STATUS) {
  return new Promise((resolve) => {
    const request = http.get(statusURL, (response) => {
      let body = '';
      response.on('data', (chunk) => {
        body += chunk;
        if (body.length > 4096) { request.destroy(); resolve(false); }
      });
      response.on('error', () => resolve(false));
      response.on('end', () => {
        try { const status = JSON.parse(body); resolve(response.statusCode === 200 && status.app === 'mmali-poultry' && status.ready === true && status.mode === 'production' && status.localClient === true); }
        catch { resolve(false); }
      });
    });
    request.setTimeout(2000, () => { request.destroy(); resolve(false); });
    request.on('error', () => resolve(false));
  });
}
function portFree() {
  return new Promise((resolve) => {
    const server = net.createServer();
    server.on('error', () => resolve(false));
    server.listen(3000, '127.0.0.1', () => server.close(() => resolve(true)));
  });
}
function runNpm(npm, args, env) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [npm, ...args], { cwd: ROOT, stdio: 'inherit', env });
    child.on('error', reject);
    child.on('exit', (code) => code === 0 ? resolve() : reject(new Error(`npm ${args.join(' ')} failed (exit ${code}). Check the messages above and retry.`)));
  });
}
function openBrowser() {
  let executable, args;
  if (process.platform === 'win32') {
    const folders = [process.env.ProgramFiles, process.env['ProgramFiles(x86)'], process.env.LOCALAPPDATA].filter(Boolean);
    const chrome = folders.map((folder) => path.join(folder, 'Google/Chrome/Application/chrome.exe')).find(fs.existsSync);
    const edge = folders.map((folder) => path.join(folder, 'Microsoft/Edge/Application/msedge.exe')).find(fs.existsSync);
    executable = chrome || edge || 'explorer.exe'; args = [URL];
  } else { executable = process.platform === 'darwin' ? 'open' : 'xdg-open'; args = [URL]; }
  const browser = spawn(executable, args, { detached: true, stdio: 'ignore' });
  browser.on('error', () => console.log(`Open this address in your browser: ${URL}`));
  browser.unref();
}
function readState(file) { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return {}; } }
function alive(pid) { try { process.kill(pid, 0); return true; } catch (error) { return error.code === 'EPERM'; } }
async function acquireLock(file) {
  const token = crypto.randomUUID();
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const fd = fs.openSync(file, 'wx');
      try { fs.writeFileSync(fd, JSON.stringify({ pid: process.pid, token })); } finally { fs.closeSync(fd); }
      return () => { if (readState(file).token === token) fs.unlinkSync(file); };
    } catch (error) {
      if (error.code !== 'EEXIST') throw error;
      const owner = readState(file);
      // A second click must not start a parallel install, build or server.
      if (!Number.isInteger(owner.pid) || owner.pid <= 0 || alive(owner.pid)) return null;
      fs.unlinkSync(file);
    }
  }
  return null;
}
async function main() {
  if (Number(process.versions.node.split('.')[0]) < 20) throw new Error('Install Node.js LTS version 20 or newer.');
  if (await isReady()) { console.log('Software is already running. Opening browser. Close its original server window before applying updates.'); openBrowser(); return; }
  if (!fs.existsSync(path.join(ROOT, '.env.local'))) throw new Error('Missing .env.local. Configure the database connection and AUTH_SECRET first. Do not share this file.');
  const runtime = path.join(ROOT, '.client-runtime'); fs.mkdirSync(runtime, { recursive: true });
  const release = await acquireLock(path.join(runtime, 'launcher.lock'));
  if (!release) {
    console.log('Another launcher is starting the software. Waiting for it...');
    for (let i = 0; i < 120; i++) { if (await isReady()) { openBrowser(); return; } await sleep(1000); }
    throw new Error('Another launcher is still active. Check its window for build progress or errors.');
  }
  try {
    if (!await portFree()) throw new Error('Port 3000 is occupied by another program or a development server. Close that program, then reopen this launcher.');
    const npm = resolveNpm();
    const env = { ...process.env, NEXT_TELEMETRY_DISABLED: '1' };
    const stateFile = path.join(runtime, 'state.json'); let state = readState(stateFile);
    const dependencies = fingerprint(ROOT, ['package.json', 'package-lock.json']);
    const installed = ['next/dist/bin/next', 'react/package.json', 'mssql/package.json', 'typescript/package.json'].every((file) => fs.existsSync(path.join(ROOT, 'node_modules', file)));
    if (!installed || state.dependencies !== dependencies) {
      console.log('Installing verified dependencies. The first launch needs internet access...');
      await runNpm(npm, [fs.existsSync(path.join(ROOT, 'package-lock.json')) ? 'ci' : 'install', '--include=dev'], env);
      state = { dependencies: fingerprint(ROOT, ['package.json', 'package-lock.json']) };
      fs.writeFileSync(stateFile, JSON.stringify(state));
    }
    const source = fingerprint(ROOT, ['app', 'components', 'lib', 'public', 'package.json', 'package-lock.json', 'next.config.mjs', 'tsconfig.json', 'postcss.config.mjs', 'tailwind.config.ts', '.env.local']);
    if (!fs.existsSync(path.join(ROOT, '.next/BUILD_ID')) || state.build !== source) {
      console.log('Building production software. This runs only after relevant files change...');
      await runNpm(npm, ['run', 'build'], { ...env, NODE_ENV: 'production' });
      state.build = source; fs.writeFileSync(stateFile, JSON.stringify(state));
    }
    console.log(`Starting software at ${URL}`);
    console.log('Keep this window open while using the software. Press Ctrl+C to stop.');
    const server = spawn(process.execPath, [npm, 'start', '--', '--hostname', '127.0.0.1'], { cwd: ROOT, stdio: 'inherit', env: { ...env, NODE_ENV: 'production', LOCAL_CLIENT_MODE: '1' } });
    let finished = false;
    const completion = new Promise((resolve) => {
      server.on('error', (error) => { finished = true; resolve({ error }); });
      server.on('exit', (code) => { finished = true; resolve({ code }); });
    });
    let opened = false;
    for (let i = 0; i < 60 && !finished; i++) {
      if (await isReady()) { openBrowser(); opened = true; break; }
      await sleep(1000);
    }
    if (!opened && !finished) console.log(`Startup is taking longer than expected. Check server messages; open ${URL} when ready.`);
    const result = await completion;
    if (result.error) throw result.error;
    if (result.code !== 0) throw new Error(`Server stopped (exit ${result.code}). Check the error above.`);
  } finally { release(); }
}
if (require.main === module) main().catch((error) => { console.error(`\nERROR: ${error.message}`); process.exitCode = 1; });
module.exports = { fingerprint, isReady, resolveNpm, acquireLock };
