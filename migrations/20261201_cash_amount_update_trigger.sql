-- Run on a restored backup first. Save original trigger definition and database backup.
-- Requires SQL Server 2012+ (THROW). Existing INSERT trigger remains unchanged.
-- Only single-row amount edits are supported; all other changed fields require review.
ALTER TRIGGER dbo.trgCreditVoucherCashUpdate
ON dbo.Credit_Voucher_Cash_Detail
AFTER UPDATE
AS
BEGIN
    SET NOCOUNT ON;
    -- chicken_house_cash_amount_v2
    IF NOT EXISTS (SELECT 1 FROM inserted) RETURN;
    IF (SELECT COUNT_BIG(*) FROM inserted) <> 1 OR (SELECT COUNT_BIG(*) FROM deleted) <> 1
        THROW 51000, 'Only one existing cash receipt line may be updated at a time.', 1;

    IF UPDATE(Sr_No) OR UPDATE(CC_Voucher_ID) OR UPDATE(Acc_Cr_ID)
       OR UPDATE(S_Inv_ID) OR UPDATE(Particulars)
        THROW 51001, 'Only cash receipt amount updates are supported.', 1;
    IF NOT UPDATE(Amount) RETURN;

    DECLARE @voucher varchar(12), @account numeric(18,0), @cash numeric(18,0),
            @old money, @new money, @total money, @oldTotal money,
            @creditId numeric(38,0), @cashId numeric(38,0);
    SELECT @voucher=CC_Voucher_ID, @account=Acc_Cr_ID, @new=Amount FROM inserted;
    SELECT @old=Amount FROM deleted;
    IF @old IS NULL OR @new IS NULL OR @new <= 0 OR @old <= 0
        THROW 51002, 'Invalid cash receipt amount.', 1;
    IF @old=@new RETURN;

    SELECT @cash=Acc_Dr_ID, @oldTotal=Amount
      FROM dbo.Credit_Voucher_Cash WITH (UPDLOCK,HOLDLOCK)
      WHERE CC_Voucher_ID=@voucher;
    SELECT @total=SUM(Amount)
      FROM dbo.Credit_Voucher_Cash_Detail WITH (UPDLOCK,HOLDLOCK)
      WHERE CC_Voucher_ID=@voucher;
    IF @cash IS NULL OR @account IS NULL OR @cash=@account OR @total IS NULL
       OR @oldTotal IS NULL OR @oldTotal<>@total-@new+@old
        THROW 51003, 'Cash voucher header total or account is inconsistent.', 1;

    IF (SELECT COUNT_BIG(*) FROM dbo.Ledger WITH (UPDLOCK,HOLDLOCK)
         WHERE Voucher_ID=@voucher AND Acc_Head_ID=@account
         AND ISNULL(DR,0)=0 AND CR=@old) <> 1
        THROW 51004, 'Cash credit posting is missing or ambiguous.', 1;
    IF (SELECT COUNT_BIG(*) FROM dbo.Ledger WITH (UPDLOCK,HOLDLOCK)
         WHERE Voucher_ID=@voucher AND Acc_Head_ID=@cash) <> 1
        THROW 51005, 'Cash debit posting is missing or ambiguous.', 1;

    SELECT @creditId=Ledger_ID FROM dbo.Ledger
      WHERE Voucher_ID=@voucher AND Acc_Head_ID=@account AND ISNULL(DR,0)=0 AND CR=@old;
    SELECT @cashId=Ledger_ID FROM dbo.Ledger
      WHERE Voucher_ID=@voucher AND Acc_Head_ID=@cash AND ISNULL(CR,0)=0 AND DR=@oldTotal;
    IF @creditId IS NULL OR @cashId IS NULL
        THROW 51006, 'Existing cash postings do not match the original amount.', 1;

    IF (SELECT COUNT_BIG(*) FROM dbo.Ledger WHERE Voucher_ID=@voucher)
       <> (SELECT COUNT_BIG(*) FROM dbo.Credit_Voucher_Cash_Detail WHERE CC_Voucher_ID=@voucher)+1
       OR (SELECT SUM(ISNULL(DR,0)-ISNULL(CR,0)) FROM dbo.Ledger WHERE Voucher_ID=@voucher)<>0
        THROW 51007, 'Existing voucher postings are inconsistent; repair separately.', 1;

    UPDATE dbo.Ledger SET CR=@new WHERE Voucher_ID=@voucher AND Ledger_ID=@creditId;
    IF @@ROWCOUNT<>1 THROW 51008, 'Credit posting update failed.', 1;
    UPDATE dbo.Ledger SET DR=@total WHERE Voucher_ID=@voucher AND Ledger_ID=@cashId;
    IF @@ROWCOUNT<>1 THROW 51009, 'Cash posting update failed.', 1;
    UPDATE dbo.Credit_Voucher_Cash SET Amount=@total WHERE CC_Voucher_ID=@voucher;
    IF @@ROWCOUNT<>1 THROW 51010, 'Cash header update failed.', 1;
END;
GO
