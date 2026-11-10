-- Re-runnable lookup indexes. Execute against the application database.
-- Ordered header indexes avoid sorting wide historical rows for recent lists.
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id=OBJECT_ID('dbo.Sales_Invoice') AND name='IX_Sales_Invoice_Recent')
  CREATE NONCLUSTERED INDEX IX_Sales_Invoice_Recent ON dbo.Sales_Invoice(S_Inv_date DESC,S_Inv_ID DESC)
    INCLUDE(Acc_Cus_ID,Acc_Emp_ID,G_Total) WITH(MAXDOP=1);
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id=OBJECT_ID('dbo.Credit_Voucher_Cash') AND name='IX_Credit_Voucher_Cash_Recent')
  CREATE NONCLUSTERED INDEX IX_Credit_Voucher_Cash_Recent ON dbo.Credit_Voucher_Cash(Voucher_Date DESC,CC_Voucher_ID DESC)
    INCLUDE(Acc_Dr_ID,Acc_Emp_ID,Amount) WITH(MAXDOP=1);
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id=OBJECT_ID('dbo.Ledger') AND name='IX_Ledger_Voucher')
  CREATE NONCLUSTERED INDEX IX_Ledger_Voucher ON dbo.Ledger(Voucher_ID)
    INCLUDE(Acc_Head_ID,DR,CR) WITH(MAXDOP=1);
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id=OBJECT_ID('dbo.Store_Ledger') AND name='IX_Store_Ledger_Voucher')
  CREATE NONCLUSTERED INDEX IX_Store_Ledger_Voucher ON dbo.Store_Ledger(Voucher_ID) WITH(MAXDOP=1);
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id=OBJECT_ID('dbo.Credit_Voucher_Cash_Detail') AND name='IX_Credit_Voucher_Cash_Detail_Voucher')
  CREATE NONCLUSTERED INDEX IX_Credit_Voucher_Cash_Detail_Voucher ON dbo.Credit_Voucher_Cash_Detail(CC_Voucher_ID)
    INCLUDE(Acc_Cr_ID,Amount) WITH(MAXDOP=1);
