const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const { fingerprint, isReady, acquireLock, resolveNpm, lanAddress } = require('../scripts/start-client.cjs');
(async () => {
  assert.equal(lanAddress({ethernet:[{family:'IPv4',internal:false,address:'192.168.1.12'}]}),'192.168.1.12');
  assert.equal(lanAddress({loopback:[{family:'IPv4',internal:true,address:'127.0.0.1'}]}),undefined);
  assert.equal(lanAddress({ethernet:[{family:'IPv4',internal:false,address:'10.0.0.5'}]}),'10.0.0.5');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'poultry-launcher-'));
  const server = http.createServer((request, response) => {
    response.setHeader('content-type','application/json');
    response.end(JSON.stringify(request.url === '/valid' ? {app:'mmali-poultry',ready:true,mode:'production',localClient:true} : request.url === '/dev' ? {app:'mmali-poultry',ready:true,mode:'development'} : {ready:true}));
  });
  try {
    fs.writeFileSync(path.join(dir,'package.json'), '{}');
    const first = fingerprint(dir,['package.json']);
    assert.equal(first,fingerprint(dir,['package.json']));
    fs.writeFileSync(path.join(dir,'package.json'), '{"changed":true}');
    assert.notEqual(first,fingerprint(dir,['package.json']));
    assert.notEqual(fingerprint(dir,['package.json'],'node-a'),fingerprint(dir,['package.json'],'node-b'));
    const lock = path.join(dir,'lock');
    const release = await acquireLock(lock);
    assert.equal(typeof release,'function');
    assert.equal(await acquireLock(lock),null,'Second click cannot install/build concurrently.');
    release();assert.equal(fs.existsSync(lock),false);
    fs.writeFileSync(lock,JSON.stringify({pid:2147483647,token:'stale'}));
    const recovered = await acquireLock(lock);assert.equal(typeof recovered,'function');recovered();
    assert.ok(fs.existsSync(resolveNpm()));
    await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
    const base = `http://127.0.0.1:${server.address().port}`;
    assert.equal(await isReady(`${base}/valid`),true);
    assert.equal(await isReady(`${base}/dev`),false);
    assert.equal(await isReady(`${base}/other`),false);
    console.log('Passed launcher source/runtime fingerprints, duplicate and stale locks, npm resolution, and production-only readiness checks.');
  } finally {server.close();fs.rmSync(dir,{recursive:true,force:true});}
})().catch(error=>{console.error(error);process.exitCode=1;});
