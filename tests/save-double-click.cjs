// Tests the shared write transport used by all entry forms.
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),ts=require('typescript');
const exportsObject={},requests=[];
vm.runInNewContext(ts.transpileModule(fs.readFileSync('lib/client.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,{
 exports:exportsObject,AbortController,setTimeout,clearTimeout,
 fetch:(url,init)=>new Promise(resolve=>requests.push({url,init,resolve})),
});
const {apiSend}=exportsObject;
const finish=(request,ok=true)=>request.resolve({ok,status:ok?200:400,json:async()=>ok?{ok:true,id:'saved'}:{ok:false,error:'Failed'}});
(async()=>{
 for(const url of ['/api/sales-invoices/batch','/api/documents/creditVoucherCash','/api/customers','/api/data/Department','/api/data/Acc_Head','/api/sales-return-notes']){
  const before=requests.length;
  const first=apiSend(url,'POST',{values:{Name:'Test'},lines:[{qty:1}]});
  const second=apiSend(url,'POST',{values:{Name:'Test'},lines:[{qty:1}]});
  assert.equal(first,second);assert.equal(requests.length,before+1,`${url} must send only one write`);
  finish(requests[before]);assert.equal((await first).ok,true);assert.equal((await second).ok,true);
 }
 const before=requests.length;
 const a=apiSend('/api/customers','POST',{name:'First'}),b=apiSend('/api/customers','POST',{name:'Second'});
 assert.equal(requests.length,before+2);finish(requests[before]);finish(requests[before+1]);await Promise.all([a,b]);
 const failedIndex=requests.length,failed=apiSend('/api/customers','POST',{name:'Retry'});finish(requests[failedIndex],false);assert.equal((await failed).ok,false);
 const retried=apiSend('/api/customers','POST',{name:'Retry'});assert.equal(requests.length,failedIndex+2);finish(requests[failedIndex+1]);assert.equal((await retried).ok,true);
 const edits=requests.length,edit=apiSend('/api/data/Department/row','PUT',{keys:{id:1},values:{Name:'New'}}),editAgain=apiSend('/api/data/Department/row','PUT',{keys:{id:1},values:{Name:'New'}});
 assert.equal(edit,editAgain);assert.equal(requests.length,edits+1);finish(requests[edits]);await edit;
 const missingIndex=requests.length,missing=apiSend('/api/sales-invoices/batch','POST',{lines:[]});
 requests[missingIndex].resolve({ok:false,status:404,json:async()=>{throw new SyntaxError('HTML response');}});
 const missingResult=await missing;
 assert.equal(missingResult.ok,false);assert.match(missingResult.error,/HTTP 404/);assert.match(missingResult.error,/Restart the server/);
 const notFoundIndex=requests.length,notFound=apiSend('/api/documents/salesInvoice','POST',{});
 requests[notFoundIndex].resolve({ok:false,status:404,json:async()=>({ok:false,error:'Invoice not found.'})});
 assert.equal((await notFound).error,'Invoice not found.','Keep valid JSON domain errors.');
 console.log('Passed double-click write protection across all entry endpoints, identical edits, independent entries and failed-save retries.');
})().catch(error=>{console.error(error);process.exitCode=1;});
