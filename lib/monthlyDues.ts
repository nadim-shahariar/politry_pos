export type MonthlyDuesRow={customerId:number;customerName:string;kg:number;sales:number;credit:number};
const money=(value:number)=>Math.round((value+Number.EPSILON)*100)/100;
export function buildMonthlyDues(rows:MonthlyDuesRow[]){
  const customers=rows.map(row=>{
    const kg=Number(row.kg)||0,sales=Number(row.sales)||0,credit=Number(row.credit)||0;
    const applied=money(Math.min(Math.max(credit,0),Math.max(sales,0)));
    return {customerId:row.customerId,customerName:row.customerName,kg,sales,credit,applied,balance:money(Math.max(sales-applied,0))};
  }).sort((a,b)=>b.balance-a.balance||a.customerName.localeCompare(b.customerName));
  const totals=customers.reduce((sum,row)=>({kg:sum.kg+row.kg,sales:sum.sales+row.sales,applied:sum.applied+row.applied,due:sum.due+row.balance}),{kg:0,sales:0,applied:0,due:0});
  return {customers,totals:{kg:money(totals.kg),sales:money(totals.sales),applied:money(totals.applied),due:money(totals.due)}};
}
