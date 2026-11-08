import sql from 'mssql';
import { getPool, query } from './db';
import { getLineAmounts } from './discounts';

const NOTE = 'Sale Return Note';
const RETURN_ACCOUNT = 7110081;
export type ReturnNoteInput = { id?: string; date: string; customerId: number; kg: number; rate: number; employeeId: number; comments: string };
export function validateReturnNote(input: unknown): ReturnNoteInput & { amount: number; particular: string } {
  if (!input || typeof input !== 'object') throw new Error('Return note data is required.');
  const raw = input as Record<string, unknown>;
  const positive = (value: unknown, label: string, whole = false) => {
    const number = typeof value === 'number' || typeof value === 'string' && value.trim() ? Number(value) : NaN;
    if (!Number.isFinite(number) || number <= 0 || whole && !Number.isSafeInteger(number)) throw new Error(`Enter a valid ${label}.`);
    return number;
  };
  const date = String(raw.date ?? '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(Date.parse(date)) || new Date(date).toISOString().slice(0,10) !== date) throw new Error('Select a valid return date.');
  const kg = positive(raw.kg, 'return KG'), rate = positive(raw.rate, 'rate per KG');
  const amount = getLineAmounts(kg, rate).gross;
  if (amount <= 0 || amount > 999999999999) throw new Error('Return amount is outside the supported range.');
  const comments = String(raw.comments ?? '').trim();
  const particular = `${NOTE} | KG=${kg}; Rate=${rate}${comments ? ` | ${comments}` : ''}`;
  // The existing credit-voucher trigger uses a varchar(200) local variable.
  if (particular.length > 120 || /[^\x20-\x7E]/.test(comments)) throw new Error('Use a short English comment (up to the remaining note space).');
  const id = raw.id ? String(raw.id) : undefined;
  if (id && !/^RN\d{6,10}$/.test(id)) throw new Error('Invalid return note number.');
  return { id, date, customerId: positive(raw.customerId, 'customer', true), kg, rate, employeeId: positive(raw.employeeId, 'posted by', true), comments, amount, particular };
}
export function nextReturnNoteNumber(rows: { id?: unknown }[]): string {
  let maximum = 0;
  for (const row of rows) {
    const match = /^RN(\d+)$/.exec(String(row.id ?? ''));
    if (match) maximum = Math.max(maximum, Number(match[1]));
  }
  if (!Number.isSafeInteger(maximum + 1) || maximum >= 9999999999) throw new Error('Return note number exceeds the supported range.');
  return `RN${String(maximum + 1).padStart(6, '0')}`;
}
export async function listReturnNotes() {
  return query(`SELECT H.CC_Voucher_ID AS id,H.Voucher_Date AS date,D.Acc_Cr_ID AS customerId,
    COALESCE(C.First_Lvl,'') + CASE WHEN C.Second_Lvl IS NULL THEN '' ELSE ' / '+C.Second_Lvl END AS customerName,
    D.Amount AS amount,D.Particulars AS particular,H.Acc_Emp_ID AS employeeId
    FROM Credit_Voucher_Cash H JOIN Credit_Voucher_Cash_Detail D ON D.CC_Voucher_ID=H.CC_Voucher_ID
    LEFT JOIN Acc_Head C ON C.Acc_Head_ID=D.Acc_Cr_ID
    WHERE H.Acc_Dr_ID=@account AND H.Particulars=@note AND H.CC_Voucher_ID LIKE 'RN%'
    ORDER BY H.Voucher_Date DESC,H.CC_Voucher_ID DESC`, {account:RETURN_ACCOUNT,note:NOTE});
}

type Run = (text: string, params?: Record<string, unknown>) => Promise<sql.IResult<Record<string, unknown>>>;
async function transact<T>(action: (run: Run) => Promise<T>): Promise<T> {
  const tx = new sql.Transaction(await getPool());
  try {
    await tx.begin(sql.ISOLATION_LEVEL.SERIALIZABLE);
    const run: Run = async (text, params = {}) => {
      const request = new sql.Request(tx);
      for (const [key,value] of Object.entries(params)) request.input(key,value as never);
      return request.query(text);
    };
    const result = await action(run);
    await tx.commit();
    return result;
  } catch (error) { try { await tx.rollback(); } catch {} throw error; }
}
async function requireNote(run: Run, id: string) {
  const found = await run('SELECT CC_Voucher_ID FROM Credit_Voucher_Cash WITH (UPDLOCK,HOLDLOCK) WHERE CC_Voucher_ID=@id AND Acc_Dr_ID=@account AND Particulars=@note;', {id,account:RETURN_ACCOUNT,note:NOTE});
  if (!found.recordset.length) throw new Error('Return note no longer exists. Reload the list.');
}
export async function saveReturnNote(input: unknown) {
  const note = validateReturnNote(input);
  return transact(async (run) => {
    const customer = await run('SELECT Acc_Head_ID FROM Acc_Head WHERE Acc_Head_ID=@customer AND Acc_Type_ID=15;', {customer:note.customerId});
    if (!customer.recordset.length) throw new Error('Select an Accounts Receivable customer.');
    const account = await run('SELECT Acc_Head_ID FROM Acc_Head WHERE Acc_Head_ID=@account;', {account:RETURN_ACCOUNT});
    if (!account.recordset.length) throw new Error('Sales return account is not configured.');
    const employee = await run('SELECT Acc_Emp_ID FROM Employee WHERE Acc_Emp_ID=@employee;', {employee:note.employeeId});
    if (!employee.recordset.length) throw new Error('Select a valid Posted By employee.');
    const numbers = await run("SELECT CC_Voucher_ID AS id FROM Credit_Voucher_Cash WITH (TABLOCKX,HOLDLOCK) WHERE CC_Voucher_ID LIKE 'RN%';");
    // The existing trigger allocates ledger IDs; hold its table lock until commit.
    const ledger = await run("SELECT Voucher_ID AS id FROM Ledger WITH (TABLOCKX,HOLDLOCK) WHERE Voucher_ID LIKE 'RN%';");
    let id = note.id;
    if (id) {
      await requireNote(run,id);
      await run('DELETE FROM Ledger WHERE Voucher_ID=@id;',{id});
      await run('DELETE FROM Credit_Voucher_Cash_Detail WHERE CC_Voucher_ID=@id;',{id});
      await run('DELETE FROM Credit_Voucher_Cash WHERE CC_Voucher_ID=@id;',{id});
    } else id = nextReturnNoteNumber([...numbers.recordset,...ledger.recordset]);
    const serial = await run('SELECT ISNULL(MAX(Sr_No),0)+1 AS serial FROM Credit_Voucher_Cash_Detail WITH (TABLOCKX,HOLDLOCK);');
    const serialNumber = Number(serial.recordset[0]?.serial);
    if (!Number.isSafeInteger(serialNumber) || serialNumber <= 0) throw new Error('Cannot allocate return note line number.');
    const params = {id,date:note.date,account:RETURN_ACCOUNT,employee:note.employeeId,amount:note.amount,note:NOTE,customer:note.customerId,particular:note.particular,serial:serialNumber};
    await run('INSERT Credit_Voucher_Cash(CC_Voucher_ID,Voucher_Date,Acc_Dr_ID,Acc_Emp_ID,Amount,Particulars,Posted) VALUES(@id,@date,@account,@employee,@amount,@note,1);',params);
    // One row per INSERT is required by the existing database trigger.
    await run('INSERT Credit_Voucher_Cash_Detail(Sr_No,CC_Voucher_ID,Acc_Cr_ID,Amount,Particulars) VALUES(@serial,@id,@customer,@amount,@particular);',params);
    const posted = await run('SELECT Acc_Head_ID,SUM(ISNULL(DR,0)) AS dr,SUM(ISNULL(CR,0)) AS cr FROM Ledger WHERE Voucher_ID=@id GROUP BY Acc_Head_ID;',{id});
    const credit = posted.recordset.find((row)=>Number(row.Acc_Head_ID)===note.customerId);
    const debit = posted.recordset.find((row)=>Number(row.Acc_Head_ID)===RETURN_ACCOUNT);
    if (posted.recordset.length !== 2 || Number(credit?.cr)!==note.amount || Number(credit?.dr)!==0 || Number(debit?.dr)!==note.amount || Number(debit?.cr)!==0) throw new Error('Return note ledger posting failed. Nothing was saved.');
    await run('UPDATE Ledger SET Particular=@particular,Qty=@kg,Item_Rate=@rate WHERE Voucher_ID=@id AND Acc_Head_ID=@customer;',{id,customer:note.customerId,particular:note.particular,kg:note.kg,rate:note.rate});
    return {id,amount:note.amount};
  });
}
export async function deleteReturnNote(id: unknown) {
  if (typeof id !== 'string' || !/^RN\d{6,10}$/.test(id)) throw new Error('Invalid return note number.');
  return transact(async (run) => {
    await requireNote(run,id);
    await run('DELETE FROM Ledger WHERE Voucher_ID=@id;',{id});
    await run('DELETE FROM Credit_Voucher_Cash_Detail WHERE CC_Voucher_ID=@id;',{id});
    await run('DELETE FROM Credit_Voucher_Cash WHERE CC_Voucher_ID=@id;',{id});
  });
}
