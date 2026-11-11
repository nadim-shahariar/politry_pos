// Exercise the real component callbacks without connecting to a database.
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),ts=require('typescript');
function load(file,deps){const exports={};vm.runInNewContext(ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}}).outputText,{exports,require:n=>deps[n]??{},document:{body:{}},window:{confirm:()=>true,setTimeout:()=>0},URLSearchParams,Intl,Date});return exports;}
const {TRANSACTIONS}=load('lib/screens/transactions.ts',{});
function harness(config,sendHandler){
 let state=[],cursor=0,tree;const requests=[],sends=[];
 const react={useState:init=>{const i=cursor++;if(!(i in state))state[i]=typeof init==='function'?init():init;return[state[i],v=>{state[i]=typeof v==='function'?v(state[i]):v;}];},useRef:init=>{const i=cursor++;return state[i]??(state[i]={current:init});},useEffect:()=>{},useMemo:f=>f(),useCallback:f=>f};
 const jsx=(type,props)=>({type,props});
 const deps={'react':react,'react-dom':{createPortal:node=>node},'react/jsx-runtime':{jsx,jsxs:jsx},'@/lib/screens/transactions':{TRANSACTIONS},'@/lib/entryValidation':load('lib/entryValidation.ts',{}),'@/lib/salesInvoiceBatch':load('lib/salesInvoiceBatch.ts',{}),'@/lib/client':{formatCell:String,apiGet:url=>new Promise(resolve=>requests.push({url,resolve})),apiSend:async(url,method,body)=>{sends.push({url,method,body});return sendHandler ? sendHandler(url,method,body) : {ok:false,error:'Test stopped before persistence'};}},'@/lib/discounts':{getDiscountPercent:()=>0,getLineAmounts:()=>({discount:0})}};
 for(const name of ['DataGrid','FormField','LookupSelect','AccountPickerDialog'])deps[`../ui/${name}`]={default:name,__esModule:true};
 const Component=load('components/screens/MasterDetailScreen.tsx',deps).default;
 function render(){cursor=0;tree=Component({config});return tree;}
 function nodes(node){if(!node||typeof node!=='object')return[];if(Array.isArray(node))return node.flatMap(n=>nodes(n));return[node,...nodes(typeof node.type==='function'?node.type(node.props):node.props?.children)];}
 const find=(type,pred=()=>true)=>nodes(tree).find(n=>n.type===type&&pred(n.props));
 const field=(col,index=0)=>nodes(nodes(tree).filter(n=>n.type==='td'&&n.props['data-field']===col)[index]).find(n=>n.type==='LookupSelect'||n.type==='input');
 render();return{render,find,field,requests,sends};
}
(async()=>{
 for (const kind of ['salesInvoice','creditVoucherCash']) {
  const config=TRANSACTIONS[kind],h=harness(config);
  h.find('button',p=>p.children==='Search').props.onClick();h.render();
  h.find('button',p=>p.children==='Find').props.onClick();
  h.requests[0].resolve({ok:true,rows:[{[config.headerPk]:'LATEST'},{[config.headerPk]:'OLDER'}],hasMore:false});
  await new Promise(setImmediate);h.render();
  h.find('button',p=>p.children==='Close Search').props.onClick();h.render();
  assert.ok(h.find('DataGrid'), 'Keep the records panel');
  const button=label=>h.find('button',p=>p['aria-label']===label+' saved entry');
  await button('Previous').props.onClick();h.render();
  h.requests[1].resolve({ok:true,rows:[{Qty:11}]});await new Promise(setImmediate);h.render();
  assert.ok(h.find('span',p=>p.children==='LATEST'));
  assert.equal(button('Next').props.disabled,true);
  await button('Previous').props.onClick();h.render();
  h.requests[2].resolve({ok:true,rows:[{Qty:22}]});await new Promise(setImmediate);h.render();
  assert.ok(h.find('span',p=>p.children==='OLDER'));
  assert.equal(button('Previous').props.disabled,true);
  await button('Next').props.onClick();h.render();
  h.requests[3].resolve({ok:true,rows:[{Qty:11}]});await new Promise(setImmediate);h.render();
  assert.ok(h.find('span',p=>p.children==='LATEST'));
  assert.equal(h.find('button',p=>p.children==='Edit').props.disabled,false);
 }
 for(const kind of ['salesInvoice','creditVoucherCash']){
  const config=TRANSACTIONS[kind],h=harness(config);
  const a={[config.headerPk]:'A',Acc_Cus_ID:1510001},b={[config.headerPk]:'B',Acc_Cus_ID:1510002};
  h.find('DataGrid').props.onDoubleClick(0,a);h.render();
  assert.equal(h.find('button',p=>p.children==='Save').props.disabled,true);
  h.find('DataGrid').props.onDoubleClick(1,b);h.render();
  h.requests[1].resolve({ok:true,rows:[{Amount:20,Qty:2}]});await new Promise(setImmediate);h.render();
  h.requests[0].resolve({ok:true,rows:[{Amount:999,Qty:999}]});await new Promise(setImmediate);h.render();
  assert.equal(h.find('button',p=>p.children==='Save').props.disabled,false);
  if(kind==='salesInvoice'){
   const customer=h.find('LookupSelect',p=>p.kind==='accountsReceivable');
   assert.equal(customer.props.disabled,false);customer.props.onChange(1510003);h.render();
  }
  await h.find('button',p=>p.children==='Save').props.onClick();h.render();
  assert.equal(h.sends.length,1);assert.equal(h.sends[0].body.originalKey,'B');
  assert.equal(h.sends[0].body.mode,'edit');assert.equal(h.sends[0].body.details[0].Qty,2);
  if(kind==='salesInvoice'){assert.equal(h.sends[0].body.values.Acc_Cus_ID,1510003);assert.equal(h.sends[0].body.details[0].Acc_Cus_ID,1510003);}
  const failed=harness(config);failed.find('DataGrid').props.onDoubleClick(0,a);failed.requests[0].resolve({ok:false,error:'Could not load lines'});await new Promise(setImmediate);failed.render();
  assert.equal(failed.find('button',p=>p.children==='Save').props.disabled,true);
 }
 for(const kind of ['salesInvoice','creditVoucherCash']) {
  const config=TRANSACTIONS[kind],h=harness(config);
  assert.equal(h.find('input',p=>p.type==='date'&&p['aria-label']==='Search records by date'),undefined);
  h.find('button',p=>p.children==='Search').props.onClick();h.render();
  const picker=h.find('input',p=>p['aria-label']==='Search records by date');
  assert.ok(picker);
  assert.ok(h.find('section',p=>p.role==='dialog'&&p['aria-modal']==='true'));
  picker.props.onChange({target:{value:'2026-11-09'}});h.render();
  h.find('button',p=>p.children==='Find').props.onClick();
  const url=new URL(h.requests[0].url,'http://localhost');
  assert.equal(url.searchParams.get('date'),'2026-11-09');
  assert.equal(url.searchParams.get('dateCol'),config.headerDateCol);
  h.requests[0].resolve({ok:true,rows:[{[config.headerPk]:'FOUND'}]});await new Promise(setImmediate);h.render();
  assert.equal(h.find('DataGrid').props.rows[0][config.headerPk],'FOUND');
  h.find('DataGrid').props.onSelect(0,{[config.headerPk]:'FOUND',Acc_Cus_ID:1510001});h.render();
  h.requests[1].resolve({ok:true,rows:[{Qty:1,Amount:20}]});await new Promise(setImmediate);h.render();
  assert.equal(h.find('button',p=>p.children==='Edit').props.disabled,false);
  await h.find('button',p=>p.children==='Delete').props.onClick();
  assert.equal(h.sends[0].url,`/api/documents/${kind}`);
  assert.equal(h.sends[0].method,'DELETE');
  assert.equal(h.sends[0].body.key,'FOUND');
  h.find('button',p=>p.children==='Close Search').props.onClick();h.render();
  assert.equal(h.find('section',p=>p.role==='dialog'),undefined);
  h.find('button',p=>p.children==='Search').props.onClick();h.render();
  assert.ok(h.find('section',p=>p.role==='dialog'));
  h.find('button',p=>p.children==='Edit').props.onClick();h.render();
  assert.equal(h.find('section',p=>p.role==='dialog'),undefined);
  assert.ok(h.find('button',p=>p.children==='Save'));
 }
 const invoiceSearch=harness(TRANSACTIONS.salesInvoice);
 invoiceSearch.find('button',p=>p.children==='Search').props.onClick();invoiceSearch.render();
 invoiceSearch.find('input',p=>p['aria-label']==='Search records').props.onChange({target:{value:'SI26-11-0001'}});invoiceSearch.render();
 assert.equal(invoiceSearch.requests.length,0,'Typing must not start historical searches before Find/Enter.');
 invoiceSearch.find('button',p=>p.children==='Find').props.onClick();
 const searchUrl=new URL(invoiceSearch.requests[0].url,'http://localhost');
 assert.equal(searchUrl.searchParams.get('search'),'SI26-11-0001');
 assert.equal(searchUrl.searchParams.has('searchOn'),false, 'Search must include names, amounts and comments.');
 assert.equal(searchUrl.searchParams.has('date'),false);
 invoiceSearch.requests[0].resolve({ok:true,rows:[]});await new Promise(setImmediate);invoiceSearch.render();
 invoiceSearch.find('input',p=>p['aria-label']==='Search records by date').props.onChange({target:{value:'2026-11-09'}});invoiceSearch.render();
 assert.equal(invoiceSearch.find('input',p=>p['aria-label']==='Search records').props.value,'SI26-11-0001');
 invoiceSearch.find('button',p=>p.children==='Find').props.onClick();
 const combinedUrl=new URL(invoiceSearch.requests[1].url,'http://localhost');
 assert.equal(combinedUrl.searchParams.get('date'),'2026-11-09');
 assert.equal(combinedUrl.searchParams.get('search'),'SI26-11-0001');
 invoiceSearch.requests[1].resolve({ok:true,rows:[]});await new Promise(setImmediate);invoiceSearch.render();
 invoiceSearch.find('input',p=>p['aria-label']==='Search records').props.onChange({target:{value:''}});invoiceSearch.render();
 invoiceSearch.find('button',p=>p.children==='Find').props.onClick();
 const dateOnlyUrl=new URL(invoiceSearch.requests[2].url,'http://localhost');
 assert.equal(dateOnlyUrl.searchParams.get('date'),'2026-11-09');
 assert.equal(dateOnlyUrl.searchParams.has('search'),false);

 const batch=harness(TRANSACTIONS.salesInvoice);
 const starting=batch.find('button',p=>p.children==='New').props.onClick();
 batch.requests[0].resolve({ok:true,invoiceId:'SI26-11-0001',manualNo:'1'});await starting;batch.render();
 for(let i=0;i<5;i++){
  if(i){batch.find('button',p=>p.children==='+ Add Line').props.onClick();batch.render();}
  for(const [col,value] of [['Acc_Cus_ID',1510001+i],['Qty',i+1],['Sales_Price',200]]){
   const control=batch.field(col);control.props.onChange(control.type==='input'?{target:{value}}:value);batch.render();
  }
 }
 // A completely untouched Add Line must not block the five completed lines.
 batch.find('button',p=>p.children==='+ Add Line').props.onClick();batch.render();
 await batch.find('button',p=>p.children==='Save').props.onClick();batch.render();
 assert.equal(batch.sends.length,1);
 assert.equal(batch.sends[0].url,'/api/sales-invoices/batch');
 assert.equal(batch.sends[0].body.lines.length,5);
 assert.equal(batch.sends[0].body.lines.reduce((sum,line)=>sum+line.qty,0),15);
 // A partly entered row must still fail validation rather than silently disappear.
 batch.field('Acc_Cus_ID').props.onChange(1510099);batch.render();
 await batch.find('button',p=>p.children==='Save').props.onClick();
 assert.equal(batch.sends.length,1);
 // A delayed goods-price lookup must follow its row when Add Line prepends a new row.
 batch.field('Acc_Item_Sales_ID',1).props.onChange(5120099);batch.render();
 batch.find('button',p=>p.children==='+ Add Line').props.onClick();batch.render();
 batch.requests[1].resolve({ok:true,row:{Sales_Price:350,Cost_Price:100}});
 await new Promise(setImmediate);batch.render();
 assert.equal(batch.field('Sales_Price',0).props.value,'');
 assert.equal(batch.field('Sales_Price',2).props.value,'350');
 for (const kind of ['salesInvoice','creditVoucherCash']) {
  const config=TRANSACTIONS[kind];let finish;
  const h=harness(config,()=>new Promise(resolve=>{finish=resolve;}));
  assert.ok(h.find('input',p=>p['aria-label']==='Search recent records'),'Recent records and quick search must remain visible beside the form.');
  h.find('DataGrid').props.onSelect(0,{[config.headerPk]:'DELETE-ME',Acc_Cus_ID:1510001});h.render();
  h.requests[0].resolve({ok:true,rows:[{Qty:1,Amount:10}]});await new Promise(setImmediate);h.render();
  const remove=h.find('button',p=>p.children==='Delete').props.onClick;
  const pending=remove();await remove();
  assert.equal(h.sends.length,1,'Double-click Delete must send only one request.');
  h.find('button',p=>p.children==='New').props.onClick();
  assert.equal(h.requests.length,1,'New must not change records during deletion.');
  finish({ok:true});await new Promise(setImmediate);
  h.requests[1].resolve({ok:true,rows:[]});await pending;h.render();
  assert.equal(h.find('DataGrid').props.selectedIndex,-1);
  assert.equal(h.find('button',p=>p.children==='Delete').props.disabled,true);
 }
 for(const kind of ['salesInvoice','creditVoucherCash']) {
  const h=harness(TRANSACTIONS[kind]),column=kind==='salesInvoice'?'Qty':'Amount';
  const account=kind==='salesInvoice'?'Acc_Cus_ID':'Acc_Cr_ID';
  const optional=kind==='salesInvoice'?'Product_Discount':'Particulars';
  const opening=h.find('button',p=>p.children==='New').props.onClick();
  h.requests[0].resolve({ok:true,invoiceId:'SI26-11-0500',manualNo:'500',voucherNo:'CC0500'});
  await opening;h.render();
  let advanced=0,invalidFocused=0;
  const control=(name,tagName='INPUT',value='12')=>({
   tagName,value,closest:()=>({getAttribute:()=>name,
    nextElementSibling:{querySelector:()=>({focus(){advanced++;}})}
   })
  });
  const event={key:'Enter',target:control(column),currentTarget:{querySelector:()=>({focus(){invalidFocused++;}})},nativeEvent:{isComposing:false},preventDefault(){},stopPropagation(){}};
  for(const override of [{repeat:true},{shiftKey:true},{nativeEvent:{isComposing:true}},{target:control(column,'TEXTAREA')},{key:'Tab'}]){
   h.find('tr',p=>p.onKeyDown).props.onKeyDown({...event,...override});h.render();
   assert.equal(h.field(column,1),undefined);
  }
  h.find('tr',p=>p.onKeyDown).props.onKeyDown(event);h.render();
  assert.equal(invalidFocused,1,'An empty compulsory field must stay on that field.');
  h.field(column).props.onChange({target:{value:'12'}});h.render();
  h.find('tr',p=>p.onKeyDown).props.onKeyDown(event);h.render();
  assert.equal(advanced,1,'Enter in a compulsory field moves to the next field, without adding a line.');
  assert.equal(h.field(column,1),undefined);
  h.find('tr',p=>p.onKeyDown).props.onKeyDown({...event,target:control(optional)});h.render();
  assert.equal(h.field(column,1),undefined,'Optional Enter cannot add a line while customer/account is missing.');
  assert.equal(invalidFocused,2);
  h.field(account).props.onChange(1510001);h.render();
  assert.equal(typeof h.field(account).props.onEnterNext,'function');
  h.field(account).props.onEnterNext(control(account,'SELECT','1510001'));
  assert.equal(advanced,2,'Confirming the receivable selection advances to the next field.');
  if(kind==='salesInvoice'){
   h.field('Sales_Price').props.onChange({target:{value:'155'}});h.render();
   h.find('tr',p=>p.onKeyDown).props.onKeyDown({...event,target:control('Godown_ID','SELECT','1')});h.render();
   assert.equal(advanced,3,'Enter advances past a preselected Store.');
  }
  h.find('tr',p=>p.onKeyDown).props.onKeyDown({...event,target:control(optional)});h.render();
  assert.equal(h.field(column,0).props.value,'');
  assert.equal(h.field(column,1).props.value,'12','Optional Enter adds a new line and preserves the completed one.');
  assert.equal(h.sends.length,0,'Keyboard navigation must never save/post the document.');
  let focused=0,scrolled=0;
  h.find('tr',p=>p.onKeyDown).props.ref({querySelector:()=>({focus(){focused++;}}),scrollIntoView(){scrolled++;}});
  assert.equal(focused,1);assert.equal(scrolled,1);
 }
 console.log('Passed invoice/voucher edit selection, out-of-order line loading, failed-load save protection, existing-key saves, customer correction, five-line batch saves, blank drafts and delayed goods lookups.');
})().catch(error=>{console.error(error);process.exitCode=1;});
