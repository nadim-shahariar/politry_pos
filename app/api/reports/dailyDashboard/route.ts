import {NextResponse} from 'next/server';
import {requireApiSession,apiErrorResponse} from '@/lib/apiAuth';
import {query} from '@/lib/db';
import {parseLedgerCriteria} from '@/lib/ledgerCriteria';
import {buildDailyDashboard,type DashboardEntry} from '@/lib/dailyDashboard';
export const dynamic='force-dynamic';
export async function GET(req:Request){
  try{
    await requireApiSession();
    const {from,toExclusive}=parseLedgerCriteria(new URL(req.url).searchParams);
    if(!from||!toExclusive)throw new Error('Select both From and To dates.');
    const rows=await query<DashboardEntry>(`
      WITH InvoiceKG AS (
        SELECT D.S_Inv_ID,SUM(ISNULL(D.Qty,0)) AS kg
        FROM Sales_Invoice_detail D JOIN Sales_Invoice H ON H.S_Inv_ID=D.S_Inv_ID
        WHERE H.S_Inv_date>=@from AND H.S_Inv_date<@toExclusive GROUP BY D.S_Inv_ID
      ), CustomerNames AS (
        SELECT Acc_Head_ID,COALESCE(First_Lvl,'')+
          CASE WHEN NULLIF(Second_Lvl,'') IS NULL THEN '' ELSE ' / '+Second_Lvl END+
          CASE WHEN NULLIF(Third_Lvl,'') IS NULL THEN '' ELSE ' / '+Third_Lvl END+
          CASE WHEN NULLIF(Forth_Lvl,'') IS NULL THEN '' ELSE ' / '+Forth_Lvl END+
          CASE WHEN NULLIF(Fifth_Lvl,'') IS NULL THEN '' ELSE ' / '+Fifth_Lvl END AS customerName
        FROM Acc_Head WHERE Acc_Type_ID=15
      )
      SELECT 'sale' AS kind,CONVERT(char(10),H.S_Inv_date,120) AS date,H.S_Inv_ID AS id,
        H.Acc_Cus_ID AS customerId,COALESCE(C.customerName,CONVERT(varchar(30),H.Acc_Cus_ID),'Unknown customer') AS customerName,
        ISNULL(K.kg,0) AS kg,ISNULL(H.G_Total,0) AS sales,CAST(0 AS money) AS cash,ISNULL(H.Descs,'') AS particular
      FROM Sales_Invoice H LEFT JOIN InvoiceKG K ON K.S_Inv_ID=H.S_Inv_ID LEFT JOIN CustomerNames C ON C.Acc_Head_ID=H.Acc_Cus_ID
      WHERE H.S_Inv_date>=@from AND H.S_Inv_date<@toExclusive
      UNION ALL
      SELECT 'cash',CONVERT(char(10),H.Voucher_Date,120),H.CC_Voucher_ID,D.Acc_Cr_ID,C.customerName,
        0,0,ISNULL(D.Amount,0),ISNULL(D.Particulars,'')
      FROM Credit_Voucher_Cash H JOIN Credit_Voucher_Cash_Detail D ON D.CC_Voucher_ID=H.CC_Voucher_ID
      JOIN CustomerNames C ON C.Acc_Head_ID=D.Acc_Cr_ID
      JOIN Acc_Head CashAccount ON CashAccount.Acc_Head_ID=H.Acc_Dr_ID AND CashAccount.Acc_Type_ID=11
      WHERE H.Voucher_Date>=@from AND H.Voucher_Date<@toExclusive
      ORDER BY date,id,kind;`,{from,toExclusive});
    return NextResponse.json({ok:true,...buildDailyDashboard(rows)});
  }catch(error){return apiErrorResponse(error,400);}
}
