-- Keep repeated goods lines on one sales invoice.
--
-- Older `lastone` databases use the composite key
--   (S_Inv_ID, Acc_Item_Sales_ID, Godown_ID, Status)
-- for Sales_Invoice_detail, so a customer cannot buy the same goods at two
-- rates on one invoice. This migration adds a per-line Sr_No and keys the
-- detail table by (S_Inv_ID, Sr_No) instead. Existing rows are numbered; no
-- financial value, header, or ledger row is changed.
--
-- IMPORTANT
--   1. Take a database backup (Backup-Lastone.bat) before running this.
--   2. Deploy the application build that writes Sr_No first. An older build
--      does not set Sr_No and would fail once the column is NOT NULL.
--   3. Run this during a quiet period, then restart the application server so
--      its cached table metadata is refreshed.
--
-- The script is re-runnable: once Sr_No is part of the primary key it only
-- prints a message and makes no changes.

SET NOCOUNT ON;
SET XACT_ABORT ON;

DECLARE @objectId int = OBJECT_ID(N'dbo.Sales_Invoice_detail');
IF @objectId IS NULL
BEGIN
  ;THROW 51000, 'dbo.Sales_Invoice_detail was not found in this database.', 1;
END

DECLARE @pkName sysname;
DECLARE @pkColumns nvarchar(max) = N'';
DECLARE @hasSrNo bit = CASE WHEN COL_LENGTH(N'dbo.Sales_Invoice_detail', N'Sr_No') IS NULL THEN 0 ELSE 1 END;

SELECT @pkName = kc.name
FROM sys.key_constraints AS kc
WHERE kc.parent_object_id = @objectId AND kc.type = 'PK';

IF @hasSrNo = 1 AND @pkName IS NOT NULL
BEGIN
  SELECT @pkColumns = STUFF((
    SELECT N',' + c.name
    FROM sys.indexes AS i
    JOIN sys.index_columns AS ic
      ON ic.object_id = i.object_id AND ic.index_id = i.index_id
    JOIN sys.columns AS c
      ON c.object_id = ic.object_id AND c.column_id = ic.column_id
    WHERE i.object_id = @objectId AND i.is_primary_key = 1 AND ic.key_ordinal > 0
    ORDER BY ic.key_ordinal
    FOR XML PATH(''), TYPE).value('.', 'nvarchar(max)'), 1, 1, N'');
END

IF @pkColumns = N'S_Inv_ID,Sr_No'
BEGIN
  PRINT 'Sales_Invoice_detail already uses (S_Inv_ID, Sr_No). Nothing to do.';
END
ELSE
BEGIN
  BEGIN TRY
    BEGIN TRANSACTION;

    IF @hasSrNo = 0
    BEGIN
      ALTER TABLE dbo.Sales_Invoice_detail ADD Sr_No int NULL;
    END

    -- Number existing lines only if the column is new, incomplete, or already
    -- duplicated. A clean non-key Sr_No is kept as-is.
    IF EXISTS (SELECT 1 FROM dbo.Sales_Invoice_detail WHERE Sr_No IS NULL)
       OR EXISTS (SELECT 1 FROM dbo.Sales_Invoice_detail GROUP BY Sr_No HAVING COUNT(*) > 1)
    BEGIN
      ;WITH Numbered AS (
        SELECT Sr_No,
               ROW_NUMBER() OVER (
                 ORDER BY S_Inv_ID, Acc_Item_Sales_ID, Godown_ID, Status
               ) AS rn
        FROM dbo.Sales_Invoice_detail
      )
      UPDATE Numbered SET Sr_No = rn;
    END

    IF EXISTS (SELECT 1 FROM sys.columns
               WHERE object_id = @objectId AND name = N'Sr_No' AND is_nullable = 1)
    BEGIN
      ALTER TABLE dbo.Sales_Invoice_detail ALTER COLUMN Sr_No int NOT NULL;
    END

    IF @pkName IS NOT NULL
    BEGIN
      EXEC(N'ALTER TABLE dbo.Sales_Invoice_detail DROP CONSTRAINT ' + QUOTENAME(@pkName) + N';');
    END

    ALTER TABLE dbo.Sales_Invoice_detail
      ADD CONSTRAINT PK_Sales_Invoice_detail PRIMARY KEY (S_Inv_ID, Sr_No);

    COMMIT TRANSACTION;
    PRINT 'Sales_Invoice_detail now allows repeated goods lines on one invoice. Restart the application server.';
  END TRY
  BEGIN CATCH
    IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
    THROW;
  END CATCH
END
