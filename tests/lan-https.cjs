const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),https=require('node:https');
const {execFileSync}=require('node:child_process');
const {isReady}=require('../scripts/start-client.cjs');
(async()=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'poultry-https-'));
  let server;
  try {
    execFileSync('openssl',['req','-x509','-newkey','rsa:2048','-nodes','-keyout',path.join(dir,'key.pem'),'-out',path.join(dir,'cert.pem'),'-days','1','-subj','/CN=localhost','-addext','subjectAltName=IP:127.0.0.1,DNS:localhost'],{stdio:'ignore'});
    execFileSync('openssl',['x509','-in',path.join(dir,'cert.pem'),'-outform','DER','-out',path.join(dir,'cert.cer')]);
    server=https.createServer({key:fs.readFileSync(path.join(dir,'key.pem')),cert:fs.readFileSync(path.join(dir,'cert.pem'))},(req,res)=>{res.setHeader('Content-Type','application/json');res.end(JSON.stringify({app:'mmali-poultry',ready:true,mode:'production',lanClient:true,localClient:false}));});
    await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
    const address=`https://127.0.0.1:${server.address().port}`;
    assert.equal(await isReady(address,path.join(dir,'cert.cer')),true);
    assert.equal(await isReady(address,path.join(dir,'missing.cer')),false);
    assert.equal(await isReady(`https://127.0.0.2:${server.address().port}`,path.join(dir,'cert.cer')),false);
    console.log('Passed LAN HTTPS readiness with a trusted DER certificate, missing-certificate handling and unreachable-host rejection.');
  }finally{if(server)await new Promise(resolve=>server.close(resolve));fs.rmSync(dir,{recursive:true,force:true});}
})().catch(error=>{console.error(error);process.exitCode=1;});
