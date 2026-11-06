import { NextResponse } from "next/server";
import { query } from "@/lib/db";

export const dynamic = "force-dynamic";

export type AccountType = {
  Acc_Type_ID: number;
  Type_Name: string;
  Acc_Natuer: number;
};

export type AccountHead = {
  Acc_Head_ID: number;
  Acc_Type_ID: number | null;
  First_Lvl: string | null;
  Second_Lvl: string | null;
  Third_Lvl: string | null;
  Forth_Lvl: string | null;
  Fifth_Lvl: string | null;
  OP_Bal: number | null;
  OP_Date: string | null;
  Active: boolean | null;
};

export async function GET() {
  try {
    const types = await query<AccountType>(
      `SELECT Acc_Type_ID, Type_Name, Acc_Natuer FROM Acc_Type ORDER BY Acc_Type_ID`
    );
    const heads = await query<AccountHead>(
      `SELECT Acc_Head_ID, Acc_Type_ID, First_Lvl, Second_Lvl, Third_Lvl, Forth_Lvl, Fifth_Lvl,
              OP_Bal, OP_Date, Active
       FROM Acc_Head ORDER BY Acc_Head_ID`
    );
    return NextResponse.json({ ok: true, types, heads });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
