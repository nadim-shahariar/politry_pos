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
      SELECT A.Acc_Head_ID AS customerId,
        COALESCE(A.First_Lvl,'')+
        CASE WHEN NULLIF(A.Second_Lvl,'') IS NULL THEN '' ELSE ' / '+A.Second_Lvl END+
        CASE WHEN NULLIF(A.Third_Lvl,'') IS NULL THEN '' ELSE ' / '+A.Third_Lvl END+
        CASE WHEN NULLIF(A.Forth_Lvl,'') IS NULL THEN '' ELSE ' / '+A.Forth_Lvl END+
        CASE WHEN NULLIF(A.Fifth_Lvl,'') IS NULL THEN '' ELSE ' / '+A.Fifth_Lvl END AS customerName,
        SUM(CASE WHEN L.Voucher_Date<@from THEN ISNULL(L.DR,0)-ISNULL(L.CR,0) ELSE 0 END) AS opening,
        SUM(CASE WHEN L.Voucher_Date>=@from THEN ISNULL(L.DR,0) ELSE 0 END) AS debit,
        SUM(CASE WHEN L.Voucher_Date>=@from THEN ISNULL(L.CR,0) ELSE 0 END) AS credit
      FROM Acc_Head A JOIN Ledger L ON L.Acc_Head_ID=A.Acc_Head_ID
      WHERE A.Acc_Type_ID=15 AND L.Voucher_Date<@toExclusive
      GROUP BY A.Acc_Head_ID,A.First_Lvl,A.Second_Lvl,A.Third_Lvl,A.Forth_Lvl,A.Fifth_Lvl`,{from,toExclusive});
    return NextResponse.json({ok:true,month,...buildMonthlyDues(rows)});
  }catch(error){return apiErrorResponse(error,400);}
}
