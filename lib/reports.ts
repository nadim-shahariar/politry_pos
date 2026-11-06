export type ReportFilter = "date" | "zone" | "customer" | "supplier" | "item" | "employee";

export type ReportDef = {
  title: string;
  description?: string;
  sql: string;
  filters?: ReportFilter[];
  /** Optional preferred column ordering / labels. */
  columns?: { key: string; label: string; format?: ColumnFormat }[];
};

export type ColumnFormat = "money" | "date" | "number" | "text" | "int";

export const REPORTS: Record<string, ReportDef> = {
  employeeList: {
    title: "Employee List",
    description: "All employees with department, designation and zone.",
    sql: `SELECT E.Acc_Emp_ID, E.E_Name, D.Desg_Name, DP.Dept_Name, Z.Zone_Name,
                 E.Phone1, E.Email, E.Join_Date, E.DOB
          FROM Employee E
          LEFT JOIN Designation D ON E.Desg_ID = D.Desg_ID
          LEFT JOIN Department DP ON E.Dept_ID = DP.Dept_ID
          LEFT JOIN Zone_Setup Z ON E.Zone_ID = Z.Zone_ID
          ORDER BY E.Acc_Emp_ID`,
  },
  bankList: {
    title: "Bank List",
    description: "Bank branches on file.",
    sql: `SELECT Bank_Info_ID, Bank_Name, Branch_Name, Address, Phone1, Email
          FROM Bank_Information ORDER BY Bank_Name`,
  },

  /* Vendor */
  vendorList: {
    title: "Vendor List",
    description: "Suppliers / vendors.",
    sql: `SELECT Acc_Sup_ID, Firm_Name, Contact_Person, Address, Phone1, Phone2, Country_Name, Descr
          FROM vSupplierInfo ORDER BY Firm_Name`,
  },
  purchaseItemList: {
    title: "Purchase Item List",
    description: "Raw materials and their pricing.",
    sql: `SELECT * FROM vPurchaseItemList ORDER BY P_Item_Name`,
  },
  purchaseOrderRpt: {
    title: "Purchase Order (P.O.)",
    description: "Purchase orders and their material lines.",
    filters: ["date", "supplier"],
    sql: `SELECT * FROM vPurchaseOrder_Invoice
          WHERE (@from IS NULL OR PO_Date >= @from) AND (@to IS NULL OR PO_Date <= @to)
                AND (@supplier IS NULL OR Firm_Name LIKE @supplier)
          ORDER BY PO_Date DESC, PO_ID`,
  },
  purchaseOrderMaterialList: {
    title: "Purchase Order Material List",
    filters: ["date"],
    sql: `SELECT * FROM vPur_Ord_MaterialList
          WHERE (@from IS NULL OR PO_Date >= @from) AND (@to IS NULL OR PO_Date <= @to)
          ORDER BY PO_Date DESC`,
  },
  purchaseTransaction: {
    title: "Purchase Transaction",
    filters: ["date"],
    sql: `SELECT P_Inv_ID, P_Inv_Date, P_Inv_No, PO_ID, G_Total, Descs, Posted
          FROM Purchase_Invoice
          WHERE (@from IS NULL OR P_Inv_Date >= @from) AND (@to IS NULL OR P_Inv_Date <= @to)
          ORDER BY P_Inv_Date DESC`,
  },
  purchaseInvoiceDetails: {
    title: "Purchase Invoice Details",
    filters: ["date"],
    sql: `SELECT * FROM vPurchase_Inv_MaterialList
          WHERE (@from IS NULL OR P_Inv_Date >= @from) AND (@to IS NULL OR P_Inv_Date <= @to)
          ORDER BY P_Inv_Date DESC`,
  },
  productWisePurchase: {
    title: "Product Wise Purchase",
    filters: ["date"],
    sql: `SELECT P_Item_Name AS Product, SUM(Qty) AS Qty, SUM(Qty * Rate) AS Amount
          FROM Purchase_Invoice_Detail D
          JOIN Purchase_Item I ON D.Acc_Item_Pur_ID = I.Acc_Item_Pur_ID
          JOIN Purchase_Invoice H ON H.P_Inv_ID = D.P_Inv_ID
          WHERE (@from IS NULL OR H.P_Inv_Date >= @from) AND (@to IS NULL OR H.P_Inv_Date <= @to)
          GROUP BY P_Item_Name ORDER BY Amount DESC`,
  },
  vendorWisePurchase: {
    title: "Vendor Wise Purchase",
    filters: ["date"],
    sql: `SELECT S.Firm_Name AS Vendor, COUNT(DISTINCT H.P_Inv_ID) AS Invoices, SUM(H.G_Total) AS Amount
          FROM Purchase_Invoice H
          LEFT JOIN Purchase_Order PO ON H.PO_ID = PO.PO_ID
          LEFT JOIN Supplier S ON PO.Acc_Sup_ID = S.Acc_Sup_ID
          WHERE (@from IS NULL OR H.P_Inv_Date >= @from) AND (@to IS NULL OR H.P_Inv_Date <= @to)
          GROUP BY S.Firm_Name ORDER BY Amount DESC`,
  },
  vendorBalance: {
    title: "Vendor Balance",
    sql: `SELECT A.Acc_Head_ID, A.First_Lvl AS Vendor,
                 SUM(ISNULL(L.DR,0)) AS DR, SUM(ISNULL(L.CR,0)) AS CR,
                 SUM(ISNULL(L.DR,0) - ISNULL(L.CR,0)) AS Balance
          FROM Ledger L JOIN Acc_Head A ON L.Acc_Head_ID = A.Acc_Head_ID
          WHERE A.First_Lvl IN (SELECT Firm_Name FROM Supplier)
          GROUP BY A.Acc_Head_ID, A.First_Lvl ORDER BY A.First_Lvl`,
  },
  purchaseReturnRpt: {
    title: "Purchase Return",
    filters: ["date"],
    sql: `SELECT * FROM vAllPurchaseReturn_Details
          WHERE (@from IS NULL OR PR_Date >= @from) AND (@to IS NULL OR PR_Date <= @to)
          ORDER BY PR_Date DESC`,
  },
  finishedProductReport: {
    title: "Finished Product Report",
    filters: ["date"],
    sql: `SELECT F.Finished_Prd_ID, F.Prd_Date, I.S_Item_Name AS Product, D.Rcv_Qty, D.Qty_Packs, F.Descs
          FROM Finished_Product F
          JOIN Finished_Product_Detail D ON F.Finished_Prd_ID = D.Finished_Prd_ID
          LEFT JOIN Sales_Item I ON D.Acc_Sales_Item_ID = I.Acc_Item_Sales_ID
          WHERE (@from IS NULL OR F.Prd_Date >= @from) AND (@to IS NULL OR F.Prd_Date <= @to)
          ORDER BY F.Prd_Date DESC`,
  },
  mixingInfo: {
    title: "Finish Product Mixing Info",
    sql: `SELECT * FROM vMixing_Mat_Info ORDER BY S_Item_Name, P_Item_Name`,
  },

  /* Customer */
  customerList: {
    title: "Customer List",
    sql: `SELECT Name, Address, Phone1, Contact_Person, Dist, Credit_Limit, E_Name AS SalesOfficer
          FROM vCustomer_Info ORDER BY Name`,
  },
  salesItemList: {
    title: "Sales Items List",
    sql: `SELECT S_Item_Name AS Item, Mes_Name AS Unit, Cost_Price, Sales_Price, Discount,
                 Weight_Per_Carton, Re_Order_Lebel
          FROM vSalesItemList ORDER BY S_Item_Name`,
  },
  salesTransaction: {
    title: "Sales Transaction",
    filters: ["date", "customer"],
    sql: `SELECT H.S_Inv_ID, H.S_Inv_date, C.Name AS Customer, H.G_Total, H.Sales_Order_No, H.Transport_Name, H.Posted
          FROM Sales_Invoice H
          LEFT JOIN Customer C ON H.Acc_Cus_ID = C.Acc_Cus_ID
          WHERE (@from IS NULL OR H.S_Inv_date >= @from) AND (@to IS NULL OR H.S_Inv_date <= @to)
                AND (@customer IS NULL OR C.Name LIKE @customer)
          ORDER BY H.S_Inv_date DESC`,
  },
  salesInvoiceRpt: {
    title: "Sales Invoice",
    filters: ["date", "customer"],
    sql: `SELECT S_Inv_ID, S_Inv_date, Name AS Customer, S_Item_Name AS Item, Qty, Sales_Price,
                 TotalAmt, G_Total, E_Name AS SalesOfficer
          FROM vSalesInvoice
          WHERE (@from IS NULL OR S_Inv_date >= @from) AND (@to IS NULL OR S_Inv_date <= @to)
                AND (@customer IS NULL OR Name LIKE @customer)
          ORDER BY S_Inv_date DESC`,
  },
  challan: {
    title: "Challan",
    filters: ["date", "customer"],
    sql: `SELECT M.Name AS Customer, M.Address, M.S_Inv_ID, M.S_Inv_date, M.E_Name AS SalesOfficer,
                 M.S_Item_Name AS Item, M.Mes_Name AS Unit, M.Qty, M.Sales_Price, M.Sale_Sub_Total, M.Product_Discount
          FROM vSales_Inv_MaterialList M
          WHERE (@from IS NULL OR M.S_Inv_date >= @from) AND (@to IS NULL OR M.S_Inv_date <= @to)
                AND (@customer IS NULL OR M.Name LIKE @customer)
          ORDER BY M.S_Inv_date DESC`,
  },
  salesInvoiceDetails: {
    title: "Sales Invoice Details",
    filters: ["date"],
    sql: `SELECT S_Item_Name AS Item, vPacking AS Packing, Qty, Sales_Price, vSubTotal
          FROM vSales_Invoice_Detail_Report ORDER BY S_Item_Name`,
  },
  salesReturnRpt: {
    title: "Sales Return",
    filters: ["date"],
    sql: `SELECT * FROM vAllSalesReturn_Details
          WHERE (@from IS NULL OR SR_Date >= @from) AND (@to IS NULL OR SR_Date <= @to)
          ORDER BY SR_Date DESC`,
  },
  salesTargetRpt: {
    title: "Sales Target",
    filters: ["date"],
    sql: `SELECT * FROM vEmployee_SalesTarget
          WHERE (@from IS NULL OR Target_Month_Year >= @from) AND (@to IS NULL OR Target_Month_Year <= @to)
          ORDER BY Target_Month_Year DESC`,
  },
  salesPriceHistory: {
    title: "Sales Price History",
    sql: `SELECT H.SalesPriceHistory_ID, I.S_Item_Name AS Item, H.Change_Price, H.Change_Date
          FROM Sales_Price_History H
          LEFT JOIN Sales_Item I ON H.Acc_Item_Sales_ID = I.Acc_Item_Sales_ID
          ORDER BY H.Change_Date DESC`,
  },
  salesBudget: {
    title: "Sales Budget",
    sql: `SELECT B.Budget_ID, A.First_Lvl AS Account, B.Budget_Month_Year, B.Amt, B.Descr
          FROM Acc_Budget B LEFT JOIN Acc_Head A ON B.Acc_Head_ID = A.Acc_Head_ID
          ORDER BY B.Budget_Month_Year DESC`,
  },
  aging: {
    title: "Aging Report",
    sql: `SELECT * FROM vCustomerAging ORDER BY Zone_Name, Name, Period`,
  },
  contributionMargin: {
    title: "Contribution Margin",
    sql: `SELECT I.S_Item_Name AS Product, SUM(D.Qty) AS Qty,
                 SUM(D.Qty * I.Sales_Price) AS SalesAmount,
                 SUM(D.Qty * I.Cost_Price) AS CostAmount,
                 SUM(D.Qty * (I.Sales_Price - I.Cost_Price)) AS Margin
          FROM Sales_Invoice_detail D JOIN Sales_Item I ON D.Acc_Item_Sales_ID = I.Acc_Item_Sales_ID
          GROUP BY I.S_Item_Name ORDER BY Margin DESC`,
  },
  marketingDues: {
    title: "Marketing Officer Dues",
    sql: `SELECT * FROM vDuesEmpGroupCr ORDER BY NameLvl1`,
  },
  customerBalance: {
    title: "Customer Balance",
    sql: `SELECT A.Acc_Head_ID, A.First_Lvl AS Customer,
                 SUM(ISNULL(L.DR,0)) AS DR, SUM(ISNULL(L.CR,0)) AS CR,
                 SUM(ISNULL(L.DR,0) - ISNULL(L.CR,0)) AS Balance
          FROM Ledger L JOIN Acc_Head A ON L.Acc_Head_ID = A.Acc_Head_ID
          WHERE A.First_Lvl IN (SELECT Name FROM Customer)
          GROUP BY A.Acc_Head_ID, A.First_Lvl ORDER BY A.First_Lvl`,
  },
  customerWiseSales: {
    title: "Customer Wise Sales",
    filters: ["date"],
    sql: `SELECT C.Name AS Customer, SUM(V.SalesQty) AS Qty, SUM(V.SalesAmt) AS Amount
          FROM vCustomerSalesQty_Amt V JOIN Customer C ON V.Acc_Cus_ID = C.Acc_Cus_ID
          WHERE (@from IS NULL OR V.S_Inv_date >= @from) AND (@to IS NULL OR V.S_Inv_date <= @to)
          GROUP BY C.Name ORDER BY Amount DESC`,
  },
  productWiseSales: {
    title: "Product Wise Sales",
    filters: ["date"],
    sql: `SELECT I.S_Item_Name AS Product, SUM(D.Qty) AS Qty, SUM(D.Qty * D.Sales_Price) AS Amount
          FROM Sales_Invoice_detail D
          JOIN Sales_Item I ON D.Acc_Item_Sales_ID = I.Acc_Item_Sales_ID
          JOIN Sales_Invoice H ON H.S_Inv_ID = D.S_Inv_ID
          WHERE (@from IS NULL OR H.S_Inv_date >= @from) AND (@to IS NULL OR H.S_Inv_date <= @to)
          GROUP BY I.S_Item_Name ORDER BY Amount DESC`,
  },
  productWiseSalesQty: {
    title: "Product Wise Sales Qty",
    filters: ["date"],
    sql: `SELECT I.S_Item_Name AS Product, SUM(V.Qty) AS Qty
          FROM vProduct_W_Sales_Actual_qty V JOIN Sales_Item I ON V.Acc_Item_Sales_ID = I.Acc_Item_Sales_ID
          WHERE (@from IS NULL OR V.S_Inv_date >= @from) AND (@to IS NULL OR V.S_Inv_date <= @to)
          GROUP BY I.S_Item_Name ORDER BY Qty DESC`,
  },
  productWiseBonus: {
    title: "Product Wise Bonus",
    filters: ["date"],
    sql: `SELECT C.Name AS Customer, I.S_Item_Name AS Product, V.S_Inv_date, V.SalesQty, V.SalesAmt
          FROM vCustomerSalesBonusQty V
          LEFT JOIN Customer C ON V.Acc_Cus_ID = C.Acc_Cus_ID
          LEFT JOIN Sales_Item I ON V.Acc_Item_Sales_ID = I.Acc_Item_Sales_ID
          WHERE (@from IS NULL OR V.S_Inv_date >= @from) AND (@to IS NULL OR V.S_Inv_date <= @to)
          ORDER BY V.S_Inv_date DESC`,
  },

  /* Accounts */
  chartOfAccounts: {
    title: "Chart of Accounts",
    sql: `SELECT Acc_Head_ID, First_Lvl, Second_Lvl, Third_Lvl, Forth_Lvl, Fifth_Lvl, Type_Name, OP_Bal, Active
          FROM vChartofAccount ORDER BY Acc_Head_ID`,
  },
  accountsLedger: {
    title: "Accounts Ledger",
    filters: ["date"],
    sql: `SELECT TOP 2000 Ledger_ID, Acc_Head_ID, First_Lvl AS Account, Voucher_Date, Voucher_ID, Particular, DR, CR, Posted
          FROM vAccountsLedger
          WHERE (@from IS NULL OR Voucher_Date >= @from) AND (@to IS NULL OR Voucher_Date <= @to)
          ORDER BY Voucher_Date DESC, Ledger_ID DESC`,
  },
  cashBankBook: {
    title: "Cash & Bank Book",
    filters: ["date"],
    sql: `SELECT TOP 2000 Voucher_Date, Voucher_ID, Particular, DR, CR
          FROM Ledger
          WHERE (@from IS NULL OR Voucher_Date >= @from) AND (@to IS NULL OR Voucher_Date <= @to)
          ORDER BY Voucher_Date DESC, Ledger_ID DESC`,
  },
  voucherTransaction: {
    title: "Voucher Transaction",
    filters: ["date"],
    sql: `SELECT TOP 2000 Voucher_ID, Voucher_Date, Acc_Head_ID, Particular, DR, CR, Posted
          FROM Ledger
          WHERE (@from IS NULL OR Voucher_Date >= @from) AND (@to IS NULL OR Voucher_Date <= @to)
          ORDER BY Voucher_Date DESC, Ledger_ID DESC`,
  },
  accountsPayable: {
    title: "Accounts Payable",
    sql: `SELECT * FROM vBillsPayableReport ORDER BY Voucher_Date DESC`,
  },
  accountsReceivable: {
    title: "Accounts Receivable",
    sql: `SELECT * FROM vBillsReceivableReport ORDER BY Voucher_Date DESC`,
  },
  accountsBudget: {
    title: "Accounts Budget",
    sql: `SELECT B.Budget_ID, A.First_Lvl AS Account, B.Budget_Month_Year, B.Amt, B.Descr
          FROM Acc_Budget B LEFT JOIN Acc_Head A ON B.Acc_Head_ID = A.Acc_Head_ID
          ORDER BY B.Budget_Month_Year DESC`,
  },
  trialBalance: {
    title: "Trial Balance",
    sql: `SELECT A.Acc_Head_ID, A.First_Lvl AS Account, T.Type_Name,
                 SUM(ISNULL(L.DR,0)) AS DR, SUM(ISNULL(L.CR,0)) AS CR,
                 SUM(ISNULL(L.DR,0) - ISNULL(L.CR,0)) AS Balance
          FROM Ledger L
          JOIN Acc_Head A ON L.Acc_Head_ID = A.Acc_Head_ID
          LEFT JOIN Acc_Type T ON A.Acc_Type_ID = T.Acc_Type_ID
          GROUP BY A.Acc_Head_ID, A.First_Lvl, T.Type_Name
          ORDER BY A.Acc_Head_ID`,
  },
  profitLoss: {
    title: "Trading - Profit & Loss Account",
    sql: `SELECT T.Type_Name, SUM(ISNULL(L.DR,0)) AS DR, SUM(ISNULL(L.CR,0)) AS CR,
                 SUM(ISNULL(L.CR,0) - ISNULL(L.DR,0)) AS Net
          FROM Ledger L
          JOIN Acc_Head A ON L.Acc_Head_ID = A.Acc_Head_ID
          JOIN Acc_Type T ON A.Acc_Type_ID = T.Acc_Type_ID
          GROUP BY T.Type_Name ORDER BY T.Type_Name`,
  },
  balanceSheet: {
    title: "Balance Sheet",
    sql: `SELECT A.Acc_Type_ID, T.Type_Name, A.Acc_Head_ID, A.First_Lvl AS Account,
                 SUM(ISNULL(L.DR,0)) AS DR, SUM(ISNULL(L.CR,0)) AS CR,
                 SUM(ISNULL(L.DR,0) - ISNULL(L.CR,0)) AS Balance
          FROM Ledger L
          JOIN Acc_Head A ON L.Acc_Head_ID = A.Acc_Head_ID
          JOIN Acc_Type T ON A.Acc_Type_ID = T.Acc_Type_ID
          GROUP BY A.Acc_Type_ID, T.Type_Name, A.Acc_Head_ID, A.First_Lvl
          ORDER BY A.Acc_Type_ID, A.Acc_Head_ID`,
  },

  /* Inventory */
  dailyGoodsStatus: {
    title: "Daily Goods Status",
    sql: `SELECT TOP 1000 * FROM vDailyGoodsStatus ORDER BY Voucher_Date DESC`,
  },
  rawMaterialStock: {
    title: "Raw Material Stock",
    sql: `SELECT Godown_Name, P_Item_Name AS Product, vStock AS Stock, vStockWeight AS Weight, Mes_Name AS Unit
          FROM vClosingStockRow ORDER BY Godown_Name, P_Item_Name`,
  },
  storeLedger: {
    title: "Store Ledger",
    sql: `SELECT TOP 2000 * FROM vBalanceStoreLedger ORDER BY Voucher_Date DESC`,
  },
  finishedProductStock: {
    title: "Finished Product Stock",
    sql: `SELECT Godown_Name, S_Item_Name AS Product, vStock AS Stock, vStockWeight AS Weight, Mes_Name AS Unit
          FROM vClosingStockFinished ORDER BY Godown_Name, S_Item_Name`,
  },
  progressReport: {
    title: "Progress Report",
    sql: `SELECT Z.Zone_Name, P.* FROM tmpTableProgressReport P
          LEFT JOIN Zone_Setup Z ON P.Zone_ID = Z.Zone_ID ORDER BY Z.Zone_Name`,
  },

  /* Tools > Marketing */
  outstandingDetails: {
    title: "Outstanding Details",
    sql: `SELECT * FROM vMktDuesOpening ORDER BY NameLvl1`,
  },
  paymentOutstanding: {
    title: "Payment Outstanding",
    sql: `SELECT * FROM vCustomerAging ORDER BY Name, Period`,
  },
  outstandingWithPaid: {
    title: "Outstanding Details With Total Paid",
    sql: `SELECT TOP 2000 * FROM vrec1 ORDER BY Voucher_Date DESC`,
  },
};

export const REPORT_KEYS = Object.keys(REPORTS);
