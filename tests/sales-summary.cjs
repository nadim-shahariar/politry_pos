const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const ts=require('typescript');
function load(file,deps={}) {const exports={};vm.runInNewContext(ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,{exports,require:name=>deps[name]??require(name),Date,URL,URLSearchParams});return exports;}
const {buildSalesSummary}=load('lib/salesSummary.ts');
const {parseLedgerCriteria}=load('lib/ledgerCriteria.ts');
const months=[{period:'2025-12',kg:100,sales:15000,debit:15000,credit:5000},{period:'2026-02',kg:50,sales:8000,debit:8500,credit:10000}];
const from=new Date('2025-12-15T00:00:00Z'),end=new Date('2026-03-01T00:00:00Z');
const monthly=buildSalesSummary(months,1000,from,end,'month');
assert.equal(monthly.rows.length,3);
assert.equal(monthly.rows[0].closing,11000);
assert.equal(monthly.rows[1].kg,0);
assert.equal(monthly.rows[1].opening,11000);
assert.equal(monthly.rows[1].closing,11000,'Inactive months retain the existing debt.');
assert.equal(monthly.totals.kg,150);assert.equal(monthly.totals.sales,23000);assert.equal(monthly.totals.closing,9500);
const yearly=buildSalesSummary(months,1000,from,end,'year');
assert.equal(yearly.rows.length,2);assert.equal(yearly.totals.closing,monthly.totals.closing);
const credit=buildSalesSummary([{period:'2026-01',kg:0,sales:0,debit:0,credit:100}],50,new Date('2026-01-01'),new Date('2026-02-01'),'month');
assert.equal(credit.totals.closing,-50,'Advance customer credits must not be clamped away.');
let authenticated=true,calls=[];
const {GET}=load('app/api/reports/salesSummary/route.ts',{
  'next/server':{NextResponse:{json:(body,options)=>({body,status:options?.status??200})}},
  '@/lib/apiAuth':{requireApiSession:async()=>{if(!authenticated)throw Object.assign(new Error('Login required'),{status:401});},apiErrorResponse:(error,status)=>({body:{ok:false,error:error.message},status:error.status??status})},
  '@/lib/salesSummary':{buildSalesSummary},'@/lib/ledgerCriteria':{parseLedgerCriteria},
  '@/lib/db':{query:async(sql,params)=>{calls.push({sql,params});return [{period:'2026-11',kg:50,sales:7500,debit:7500,credit:2000,opening:1000}];}},
});
(async()=>{
  const response=await GET(new Request('http://localhost/api/reports/salesSummary?from=2026-11-01&to=2026-11-09&account=1510001&group=month'));
  assert.equal(response.status,200);assert.equal(response.body.totals.closing,6500);
  assert.equal(calls[0].params.toExclusive.toISOString(),'2026-11-10T00:00:00.000Z');
  assert.equal(calls[0].params.account,1510001);
  assert.ok(calls[0].sql.includes('GROUP BY D.S_Inv_ID'),'Invoice quantities must be aggregated before joining header sales.');
  assert.ok(calls[0].sql.includes('A.Acc_Type_ID=15'),'Balances must use customer receivable accounts.');
  const before=calls.length;
  for(const query of ['from=2026-11-10&to=2026-11-09','from=2026-02-30&to=2026-03-01','from=2026-11-01','from=2026-11-01&to=2026-11-09&group=day']) {
    assert.equal((await GET(new Request(`http://localhost/api/reports/salesSummary?${query}`))).status,400);
  }
  assert.equal(calls.length,before);
  authenticated=false;
  assert.equal((await GET(new Request('http://localhost/api/reports/salesSummary?from=2026-11-01&to=2026-11-09'))).status,401);
  assert.equal(calls.length,before);
  console.log('Passed monthly/yearly summaries, inactive months, prior debt, advances, credits/returns, inclusive dates, SQL scope, invalid inputs and authentication.');
})().catch(error=>{console.error(error);process.exitCode=1;});
