-- Stable ledger ordering key.
--
-- The customer ledger is ordered by Voucher_Date and then by Ledger_ID, but
-- Ledger_ID is not an identity column: the legacy detail triggers assign
-- "MAX(Ledger_ID) + 1" on every insert. Re-saving a document therefore gives
-- its postings new, higher Ledger_ID values, and the entry jumps to the end of
-- its date instead of staying where it was entered.
--
-- Seq_No keeps the position a voucher had when it was first posted. Existing
-- rows stay NULL and fall back to Ledger_ID (ISNULL(Seq_No, Ledger_ID)), so no
-- data rewrite is needed. The application only writes Seq_No when it rebuilds
-- an existing voucher's postings, copying the voucher's original position.
--
-- Safe to rerun. Apply, then restart the application so the cached table
-- metadata sees the new column.

IF COL_LENGTH('dbo.Ledger', 'Seq_No') IS NULL
BEGIN
    ALTER TABLE dbo.Ledger ADD Seq_No numeric(18, 0) NULL;
END
GO

-- Optional verification:
-- SELECT COUNT(*) AS rows_without_seq FROM dbo.Ledger WHERE Seq_No IS NULL;
-- SELECT Voucher_ID, Seq_No FROM dbo.Ledger WHERE Seq_No IS NOT NULL GROUP BY Voucher_ID, Seq_No;
