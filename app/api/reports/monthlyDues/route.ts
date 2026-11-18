import {NextResponse} from 'next/server';
import {requireApiSession,apiErrorResponse} from '@/lib/apiAuth';
import {query} from '@/lib/db';
import {parseLedgerCriteria} from '@/lib/ledgerCriteria';
import {buildMonthlyDues,type MonthlyDuesRow} from '@/lib/monthlyDues';
export const dynamic='force-dynamic';
export async function GET(req:Request){
  try{
    await requireApiSession();
    const month=new URL(req.url).searchParams.get('month')??'';
    if(!/^\d{4}-\d{2}$/.test(month))throw new Error('Select a valid month.');
    const {from}=parseLedgerCriteria(new URLSearchParams({from:`${month}-01`}));
    const toExclusive=new Date(from!.getTime());toExclusive.setUTCMonth(toExclusive.getUTCMonth()+1);
    if(toExclusive.getUTCFullYear()>9999)throw new Error('Select a month before December 9999.');
    const rows=await query<MonthlyDuesRow>(`
      WITH InvoiceTotals AS (
        SELECT H.Acc_Cus_ID AS customerId,SUM(ISNULL(H.G_Total,0)) AS sales
        FROM Sales_Invoice H
        WHERE H.S_Inv_date>=@from AND H.S_Inv_date<@toExclusive
        GROUP BY H.Acc_Cus_ID
      ), InvoiceKG AS (
        SELECT H.Acc_Cus_ID AS customerId,SUM(ISNULL(D.Qty,0)) AS kg
        FROM Sales_Invoice H JOIN Sales_Invoice_detail D ON D.S_Inv_ID=H.S_Inv_ID
        WHERE H.S_Inv_date>=@from AND H.S_Inv_date<@toExclusive
        GROUP BY H.Acc_Cus_ID
      ), MonthCredits AS (
        SELECT Acc_Head_ID,SUM(ISNULL(CR,0)) AS credit FROM Ledger
        WHERE Voucher_Date>=@from AND Voucher_Date<@toExclusive
        GROUP BY Acc_Head_ID
      )
      SELECT A.Acc_Head_ID AS customerId,
        COALESCE(A.First_Lvl,'')+
        CASE WHEN NULLIF(A.Second_Lvl,'') IS NULL THEN '' ELSE ' / '+A.Second_Lvl END+
        CASE WHEN NULLIF(A.Third_Lvl,'') IS NULL THEN '' ELSE ' / '+A.Third_Lvl END+
        CASE WHEN NULLIF(A.Forth_Lvl,'') IS NULL THEN '' ELSE ' / '+A.Forth_Lvl END+
        CASE WHEN NULLIF(A.Fifth_Lvl,'') IS NULL THEN '' ELSE ' / '+A.Fifth_Lvl END AS customerName,
        ISNULL(K.kg,0) AS kg,S.sales,ISNULL(C.credit,0) AS credit
      FROM InvoiceTotals S JOIN Acc_Head A ON A.Acc_Head_ID=S.customerId
      LEFT JOIN InvoiceKG K ON K.customerId=S.customerId
      LEFT JOIN MonthCredits C ON C.Acc_Head_ID=S.customerId
      WHERE A.Acc_Type_ID=15`,{from,toExclusive});
    return NextResponse.json({ok:true,month,...buildMonthlyDues(rows)});
  }catch(error){return apiErrorResponse(error,400);}
}
