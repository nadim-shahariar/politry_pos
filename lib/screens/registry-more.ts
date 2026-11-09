import { REGISTRY } from "./registry";
import type { ReportScreen, ChartScreen, CustomScreen } from "./types";

function report(id: number, reportKey: string, title: string, filters?: string[]) {
  REGISTRY[id] = { kind: "report", reportKey, title, filters } satisfies ReportScreen;
}

function chart(id: number, chartKey: string, title: string) {
  REGISTRY[id] = { kind: "chart", chartKey, title } satisfies ChartScreen;
}

function custom(id: number, componentKey: string, title: string, windowWidth?: number, windowHeight?: number) {
  REGISTRY[id] = { kind: "custom", componentKey, title, windowWidth, windowHeight } satisfies CustomScreen;
}

/* File */
custom(2, "logon", "Logon");
custom(117, "logon", "Logon");
custom(3, "open", "Open");
custom(4, "exit", "Exit");

/* List > Reports */
report(22, "employeeList", "Employee List");
report(23, "bankList", "Bank List");

/* Vendor */
custom(29, "purchaseOrder", "Purchase Order");
custom(30, "purchaseInvoice", "Purchase Invoice");
custom(31, "purchaseReturn", "Purchase Return");
custom(33, "billsPayCash", "Bills Pay Cash");
custom(34, "billsPayBank", "Bills Pay Bank");
report(36, "vendorList", "Vendor List");
report(37, "purchaseItemList", "Purchase Item List");
report(38, "purchaseOrderRpt", "Purchase Order (P.O.)", ["date", "supplier"]);
report(39, "purchaseOrderMaterialList", "Purchase Order Material List", ["date"]);
report(40, "purchaseTransaction", "Purchase Transaction", ["date"]);
report(41, "purchaseInvoiceDetails", "Purchase Invoice Details", ["date"]);
report(42, "productWisePurchase", "Product Wise Purchase", ["date"]);
report(43, "vendorWisePurchase", "Vendor Wise Purchase", ["date"]);
report(44, "vendorBalance", "Vendor Balance");
report(45, "purchaseReturnRpt", "Purchase Return", ["date"]);
custom(47, "finishedProduct", "Finished Product");
report(48, "finishedProductReport", "Finished Product Report", ["date"]);
report(49, "mixingInfo", "Finish Product Mixing Info");

custom(132, "dailyDashboard", "Daily Dashboard", 1200, 760);

/* Customer */
custom(53, "salesTarget", "Sales Target");
custom(54, "salesInvoice", "Sales Invoice");
custom(55, "salesReturn", "Sales Return");
custom(56, "yearEndDiscount", "Year End Discount");
custom(58, "paymentReceiveCash", "Payment Receive Cash");
custom(59, "paymentReceiveBank", "Payment Receive Bank");
report(61, "customerList", "Customer List");
custom(130, "customerLedger", "Report Criteria Screen", 720, 460);
custom(131, "salesSummary", "Sales & Due Summary", 1180, 720);
report(62, "salesItemList", "Sales Items List");
report(63, "salesTransaction", "Sales Transaction", ["date", "customer"]);
report(64, "salesInvoiceRpt", "Sales Invoice", ["date", "customer"]);
report(65, "challan", "Challan", ["date", "customer"]);
report(66, "salesInvoiceDetails", "Sales Invoice Details", ["date"]);
report(67, "salesReturnRpt", "Sales Return", ["date"]);
report(68, "salesTargetRpt", "Sales Target", ["date"]);
report(69, "salesPriceHistory", "Sales Price History");
report(70, "salesBudget", "Sales Budget");
report(71, "aging", "Aging Report");
report(72, "contributionMargin", "Contribution Margin");
report(73, "marketingDues", "Marketing Officer Dues");
report(74, "customerBalance", "Customer Balance");
report(75, "customerWiseSales", "Customer Wise Sales", ["date"]);
report(76, "productWiseSales", "Product Wise Sales", ["date"]);
report(77, "productWiseSalesQty", "Product Wise Sales Qty", ["date"]);
report(78, "productWiseBonus", "Product Wise Bonus", ["date"]);

/* Accounts */
custom(80, "chartOfAccounts", "Chart of Accounts");
custom(82, "creditVoucherBank", "Credit Voucher Bank");
custom(83, "creditVoucherCash", "Credit Voucher Cash");
custom(84, "debitVoucherBank", "Debit Voucher Bank");
custom(85, "debitVoucherCash", "Debit Voucher Cash");
custom(86, "journalVoucher", "Journal Voucher");
report(88, "chartOfAccounts", "Chart of Accounts");
report(89, "accountsLedger", "Accounts Ledger", ["date"]);
report(90, "cashBankBook", "Cash & Bank Book", ["date"]);
report(91, "voucherTransaction", "Voucher Transaction", ["date"]);
report(92, "accountsPayable", "Accounts Payable");
report(93, "accountsReceivable", "Accounts Receivable");
report(94, "accountsBudget", "Accounts Budget");
report(95, "trialBalance", "Trial Balance");
report(96, "profitLoss", "Trading - Profit & Loss Account");
report(97, "balanceSheet", "Balance Sheet");

/* Inventory */
custom(99, "adjustmentVoucher", "Adjustment Voucher");
custom(100, "storeTransfer", "Store Transfer");
report(102, "dailyGoodsStatus", "Daily Goods Status");
report(103, "rawMaterialStock", "Raw Material Stock");
report(104, "storeLedger", "Store Ledger");
report(105, "finishedProductStock", "Finished Product Stock");

/* Graph */
chart(107, "salesMonthWise", "Sales (Month Wise)");
chart(108, "salesProductWise", "Sales (Product Wise)");
chart(109, "arZoneWise", "Accounts Receivable (Zone Wise)");
chart(110, "budgetActualProduct", "Sales Budget & Actual (Product Wise)");
chart(111, "budgetActualZone", "Sales Budget & Actual (Zone Wise)");
report(113, "progressReport", "Progress Report");
chart(114, "productWiseSalesGraph", "Product Wise Sales");

/* Tools */
custom(116, "securityAccess", "Security Access Authority Control");
custom(119, "backup", "Backup");
custom(120, "restore", "Restore");
custom(122, "temp", "Temp");
report(124, "outstandingDetails", "Outstanding Details");
report(125, "paymentOutstanding", "Payment Outstanding");
report(126, "outstandingWithPaid", "Outstanding Details With Total Paid");

/* Help */
custom(128, "about", "About AccinV Plus");

export {};
