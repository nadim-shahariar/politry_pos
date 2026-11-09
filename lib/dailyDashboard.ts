export type DashboardEntry = {kind:'sale'|'cash';date:string;id:string;customerId:number;customerName:string;kg:number;sales:number;cash:number;particular:string};
export function buildDailyDashboard(input: DashboardEntry[]) {
  const entries=input.map(row=>({...row,kg:Number(row.kg)||0,sales:Number(row.sales)||0,cash:Number(row.cash)||0}));
  const customers=new Map<number,{customerId:number;customerName:string;kg:number;sales:number;cash:number}>();
  const days=new Map<string,{date:string;kg:number;sales:number;cash:number}>();
  let kg=0,sales=0,cash=0;
  for(const row of entries){
    kg+=row.kg;sales+=row.sales;cash+=row.cash;
    const customer=customers.get(row.customerId)??{customerId:row.customerId,customerName:row.customerName,kg:0,sales:0,cash:0};
    customer.kg+=row.kg;customer.sales+=row.sales;customer.cash+=row.cash;customers.set(row.customerId,customer);
    const day=days.get(row.date)??{date:row.date,kg:0,sales:0,cash:0};day.kg+=row.kg;day.sales+=row.sales;day.cash+=row.cash;days.set(row.date,day);
  }
  return {totals:{kg,sales,cash,customers:customers.size},customers:[...customers.values()].sort((a,b)=>a.customerName.localeCompare(b.customerName)),days:[...days.values()].sort((a,b)=>a.date.localeCompare(b.date)),sales:entries.filter(row=>row.kind==='sale'),receipts:entries.filter(row=>row.kind==='cash')};
}
