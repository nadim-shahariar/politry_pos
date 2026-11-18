export type MonthlyDuesRow={customerId:number;customerName:string;opening:number;debit:number;credit:number};
export function buildMonthlyDues(rows:MonthlyDuesRow[]){
  const customers=rows.map(row=>({...row,opening:Number(row.opening)||0,debit:Number(row.debit)||0,credit:Number(row.credit)||0})).map(row=>({...row,balance:Math.round((row.opening+row.debit-row.credit)*100)/100})).filter(row=>row.balance!==0).sort((a,b)=>b.balance-a.balance||a.customerName.localeCompare(b.customerName));
  return {customers,totals:customers.reduce((total,row)=>({due:total.due+Math.max(row.balance,0),advance:total.advance+Math.max(-row.balance,0),customers:total.customers+(row.balance>0?1:0)}),{due:0,advance:0,customers:0})};
}
