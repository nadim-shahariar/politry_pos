import { NextResponse } from 'next/server';
import { query } from '@/lib/db';
import { requireApiSession, apiErrorResponse } from '@/lib/apiAuth';
import { parseLedgerCriteria } from '@/lib/ledgerCriteria';
import { buildSalesSummary, type SalesMonth } from '@/lib/salesSummary';
export const dynamic = 'force-dynamic';
export async function GET(req: Request) {
  try {
    await requireApiSession();
    const params = new URL(req.url).searchParams;
    const {account,from,toExclusive} = parseLedgerCriteria(params);
    const group = params.get('group') ?? 'month';
    if (!from || !toExclusive) throw new Error('Select both From and To dates.');
    if (group !== 'month' && group !== 'year') throw new Error('Invalid report grouping.');
    if (toExclusive.getUTCFullYear()-from.getUTCFullYear()>100) throw new Error('Select a date range of 100 years or less.');
    // Pre-aggregate detail KG per invoice so header sales are never multiplied by line count.
    // Ledger totals use the same customer-account scope and DR - CR balance as Customer Ledger.
    const records = await query<SalesMonth & {opening: number}>(`
      WITH InvoiceKG AS (
        SELECT D.S_Inv_ID,SUM(ISNULL(D.Qty,0)) AS kg
        FROM Sales_Invoice_detail D JOIN Sales_Invoice H ON H.S_Inv_ID=D.S_Inv_ID
        WHERE H.S_Inv_date>=@from AND H.S_Inv_date<@toExclusive AND (@account IS NULL OR H.Acc_Cus_ID=@account)
        GROUP BY D.S_Inv_ID
      ), Sales AS (
        SELECT CONVERT(char(7),H.S_Inv_date,120) AS period,SUM(ISNULL(K.kg,0)) AS kg,SUM(ISNULL(H.G_Total,0)) AS sales
        FROM Sales_Invoice H LEFT JOIN InvoiceKG K ON K.S_Inv_ID=H.S_Inv_ID
        WHERE H.S_Inv_date>=@from AND H.S_Inv_date<@toExclusive AND (@account IS NULL OR H.Acc_Cus_ID=@account)
        GROUP BY CONVERT(char(7),H.S_Inv_date,120)
      ), Movements AS (
        SELECT CONVERT(char(7),L.Voucher_Date,120) AS period,SUM(ISNULL(L.DR,0)) AS debit,SUM(ISNULL(L.CR,0)) AS credit
        FROM Ledger L JOIN Acc_Head A ON A.Acc_Head_ID=L.Acc_Head_ID AND A.Acc_Type_ID=15
        WHERE L.Voucher_Date>=@from AND L.Voucher_Date<@toExclusive AND (@account IS NULL OR L.Acc_Head_ID=@account)
        GROUP BY CONVERT(char(7),L.Voucher_Date,120)
      ), Opening AS (
        SELECT ISNULL(SUM(ISNULL(L.DR,0)-ISNULL(L.CR,0)),0) AS opening
        FROM Ledger L JOIN Acc_Head A ON A.Acc_Head_ID=L.Acc_Head_ID AND A.Acc_Type_ID=15
        WHERE L.Voucher_Date<@from AND (@account IS NULL OR L.Acc_Head_ID=@account)
      )
      SELECT COALESCE(S.period,M.period,'') AS period,ISNULL(S.kg,0) AS kg,ISNULL(S.sales,0) AS sales,
        ISNULL(M.debit,0) AS debit,ISNULL(M.credit,0) AS credit,O.opening
      FROM Sales S FULL OUTER JOIN Movements M ON M.period=S.period RIGHT JOIN Opening O ON 1=1
      ORDER BY period;`,{account,from,toExclusive});
    return NextResponse.json({ok:true,...buildSalesSummary(records,Number(records[0]?.opening)||0,from,toExclusive,group)});
  } catch (error) { return apiErrorResponse(error,400); }
}
