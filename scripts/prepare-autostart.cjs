'use strict';
const path = require('node:path');
const {spawnSync} = require('node:child_process');
const {lanAddress} = require('./start-client.cjs');
if (process.platform !== 'win32') { console.error('Run this setup on the Windows PC.'); process.exit(1); }
const address = lanAddress();
if (!address) { console.error('Connect this PC to the office LAN first.'); process.exit(1); }
const result = spawnSync('powershell.exe',['-NoLogo','-NoProfile','-ExecutionPolicy','Bypass','-File',path.join(__dirname,'setup-lan.ps1'),'-Address',address],{stdio:'inherit'});
if (result.error) console.error(result.error.message);
process.exit(result.status ?? 1);
