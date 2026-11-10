import type { FieldSpec, GridSpec } from "./types";

export type MasterDetailConfig = {
  title: string;
  caption: string;
  headerTable: string;
  headerPk: string;
  headerDateCol: string;
  headerFields: FieldSpec[];
  detailTable: string;
  detailFk: string;
  /** Auto-incrementing serial column in the detail table, if any. */
  serialCol?: string;
  detailFields: FieldSpec[];
  /** Column that marks a detail row as a "credit" line (for vouchers). */
  amount?: { qty?: string; rate?: string; total: string };
  gridColumns?: GridSpec[];
  /**
   * Header rendering. "grid" (default) is the generic stacked label layout;
   * "classic" is the two-column, inline right-aligned label layout used by
   * the original desktop app.
   */
  headerLayout?: "grid" | "classic";
  /** Label for the computed per-line total column in classic mode. */
  lineTotalLabel?: string;
  /** Optional fixed widths that make a wide detail grid fit its panel. */
  detailColumnWidths?: Record<string, number>;
  lineTotalWidth?: number;
  fitDetailGrid?: boolean;
  /** Classic layout only: show a read-only live stock indicator. */
  showStock?: boolean;
  /** Width of the right-hand records panel (defaults to 320). */
  recordPanelWidth?: number;
  /** Show Save/Cancel in the left toolbar while editing. */
  sidebarEditActions?: boolean;
  /** Clear header and line state after a successful save. */
  resetAfterSave?: boolean;
  /** Generate the next SIYY-MM-#### number when a new invoice begins. */
  autoInvoiceNumber?: boolean;
  /** Start a new document with one editable detail row. */
  initialDetailRow?: boolean;
  /** Show a Print button that opens an invoice print preview. */
  printable?: boolean;
  /** Columns the sidebar Search box queries (defaults to the header PK). */
  searchOn?: string[];
};

const s = (col: string, label: string, extra: Partial<FieldSpec> = {}): FieldSpec => ({
  col,
  label,
  ...extra,
});

export const TRANSACTIONS: Record<string, MasterDetailConfig> = {
  salesInvoice: {
    title: "Sales Invoice",
    caption: "Sales Invoice: Select or create a new invoice...",
    headerTable: "Sales_Invoice",
    headerPk: "S_Inv_ID",
    headerDateCol: "S_Inv_date",
    headerLayout: "classic",
    lineTotalLabel: "Subtotal",
    fitDetailGrid: true,
    lineTotalWidth: 80,
    detailColumnWidths: {
      Acc_Cus_ID: 180,
      Godown_ID: 110,
      Acc_Item_Sales_ID: 120,
      Qty: 55,
      Sales_Price: 70,
      Product_Discount: 75,
      Status: 60,
      Descs: 75,
    },
    showStock: true,
     recordPanelWidth: 250,
    printable: true,
    sidebarEditActions: true,
    resetAfterSave: true,
    autoInvoiceNumber: true,
    initialDetailRow: true,
    headerFields: [
      s("S_Inv_ID", "Invoice No", {
        inlineLabel: true,
        labelAlign: "right",
        companionCol: "S_Inv_No_Manual",
      }),
      s("S_Inv_date", "Date", { type: "date", inlineLabel: true, labelAlign: "right" }),
      s("Sales_Order_No", "Order No", { inlineLabel: true, labelAlign: "right", defaultValue: "1" }),
      s("Transport_Name", "Transport", { inlineLabel: true, labelAlign: "right", defaultValue: "SELF" }),
      s("Destination", "Destination", { inlineLabel: true, labelAlign: "right" }),
      s("Acc_Emp_ID", "Posted By", {
        type: "select",
        lookup: "employee",
        zone: "right",
        inlineLabel: true,
        labelAlign: "right",
        defaultValue: 1,
      }),
      s("Descs", "Comments", {
        type: "textarea",
        zone: "right",
        inlineLabel: true,
        labelAlign: "right",
      }),
      s("Collection_Date", "Collection Date", {
        type: "date",
        zone: "bottom",
        inlineLabel: true,
        labelAlign: "right",
      }),
      s("Posted", "Posted", {
        type: "checkbox",
        zone: "footer",
        inlineLabel: true,
        labelAlign: "right",
        defaultValue: true,
      }),
      s("S_Inv_No_Manual", "Manual No", { hidden: true }),
      s("G_Total", "Grand Total", { type: "money", readOnly: true, hidden: true }),
    ],
    detailTable: "Sales_Invoice_detail",
    detailFk: "S_Inv_ID",
    detailFields: [
      s("Acc_Cus_ID", "Customer", { type: "select", lookup: "accountsReceivable" }),
      s("Godown_ID", "Store", { type: "select", lookup: "godown", defaultValue: 1, defaultLabel: "MMALI" }),
      s("Acc_Item_Sales_ID", "Goods", { type: "select", lookup: "salesItem", defaultValue: 5120025, defaultLabel: "Chicken" }),
      s("Qty", "Qty", { type: "number" }),
      s("Sales_Price", "Price", { type: "money" }),
      s("Product_Discount", "Discount%", { type: "money" }),
      s("Status", "Status", { defaultValue: "Sales" }),
      s("Descs", "Particulars"),
      s("Qty_Weight", "Weight", { type: "number", hidden: true }),
      s("Cost_Price", "Cost", { type: "money", hidden: true }),
    ],
    amount: { qty: "Qty", rate: "Sales_Price", total: "Amount" },
    gridColumns: [
      { col: "Acc_Item_Sales_ID", label: "Item", lookup: "salesItem", width: 200 },
      { col: "Qty", label: "Qty", align: "right" },
      { col: "Sales_Price", label: "Rate", format: "money", align: "right" },
      { col: "Product_Discount", label: "Discount", format: "money", align: "right" },
    ],
  },

  salesReturn: {
    title: "Sales Return",
    caption: "Sales Return: Select or create a new return...",
    headerTable: "Sales_Return",
    headerPk: "SR_Inv_ID",
    headerDateCol: "SR_Date",
    headerLayout: "classic",
    lineTotalLabel: "Return Amount",
    fitDetailGrid: true,
    lineTotalWidth: 82,
    detailColumnWidths: {
      Godown_ID: 115,
      Acc_Item_Sales_ID: 180,
      SR_Qty: 65,
      SR_Rate: 75,
      SR_Status: 70,
      Descs: 120,
    },
    recordPanelWidth: 250,
    sidebarEditActions: true,
    resetAfterSave: true,
    initialDetailRow: true,
    headerFields: [
      s("SR_Inv_ID", "Return No", { inlineLabel: true, labelAlign: "right", readOnly: true }),
      s("S_Inv_ID", "Sales Invoice (optional)", {
        type: "select",
        lookup: "salesInvoice",
        inlineLabel: true,
        labelAlign: "right",
      }),
      s("Acc_Cus_ID", "Customer", {
        type: "select",
        lookup: "accountsReceivable",
        inlineLabel: true,
        labelAlign: "right",
      }),
      s("Acc_Emp_ID", "Posted By", {
        type: "select",
        lookup: "employee",
        inlineLabel: true,
        labelAlign: "right",
        defaultValue: 1,
      }),
      s("Descs", "Comments", {
        type: "textarea",
        inlineLabel: true,
        labelAlign: "right",
      }),
      s("SR_Date", "Date", {
        type: "date",
        zone: "right",
        inlineLabel: true,
        labelAlign: "right",
      }),
      s("Posted", "Posted", {
        type: "checkbox",
        zone: "footer",
        inlineLabel: true,
        labelAlign: "right",
        defaultValue: true,
      }),
      s("G_Total", "Total Amount", { type: "money", readOnly: true, hidden: true }),
    ],
    detailTable: "Sales_Return_Detail",
    detailFk: "SR_Inv_ID",
    detailFields: [
      s("Godown_ID", "Store", { type: "select", lookup: "godown", defaultValue: 1, defaultLabel: "MMALI" }),
      s("Acc_Item_Sales_ID", "Goods", { type: "select", lookup: "salesItem", defaultValue: 5120025, defaultLabel: "Chicken" }),
      s("SR_Qty", "Return KG", { type: "number" }),
      s("SR_Rate", "Rate / KG", { type: "money" }),
      s("SR_Status", "Status", { defaultValue: "SR" }),
      s("Descs", "Particulars"),
    ],
    amount: { qty: "SR_Qty", rate: "SR_Rate", total: "Amount" },
  },
  purchaseOrder: {
    title: "Purchase Order",
    caption: "Purchase Order: Select or create a new order...",
    headerTable: "Purchase_Order",
    headerPk: "PO_ID",
    headerDateCol: "PO_Date",
    headerFields: [
      s("PO_ID", "Order No"),
      s("PO_Date", "Order Date", { type: "date" }),
      s("Validity_Date", "Validity Date", { type: "date" }),
      s("Acc_Sup_ID", "Vendor", { type: "select", lookup: "supplier", span: 2 }),
      s("Prepared_By_Emp", "Prepared By", { type: "select", lookup: "employee" }),
      s("G_Total", "Total Amount", { type: "money", readOnly: true }),
      s("Order_Cancel", "Cancelled", { type: "checkbox" }),
      s("Descs", "Remarks", { type: "textarea", span: 3 }),
    ],
    detailTable: "Purchase_Order_Detail",
    detailFk: "PO_ID",
    detailFields: [
      s("Acc_Item_Pur_Id", "Item", { type: "select", lookup: "purchaseItem" }),
      s("Qty", "Qty", { type: "number" }),
      s("Rate", "Rate", { type: "money" }),
      s("Descs", "Remarks"),
    ],
    amount: { qty: "Qty", rate: "Rate", total: "Amount" },
  },

  purchaseInvoice: {
    title: "Purchase Invoice",
    caption: "Purchase Invoice: Select or create a new invoice...",
    headerTable: "Purchase_Invoice",
    headerPk: "P_Inv_ID",
    headerDateCol: "P_Inv_Date",
    headerFields: [
      s("P_Inv_ID", "Invoice No"),
      s("P_Inv_Date", "Invoice Date", { type: "date" }),
      s("P_Inv_No", "Vendor Invoice No"),
      s("PO_ID", "Purchase Order"),
      s("Acc_Head_ID", "Vendor Account", { type: "select", lookup: "accHead", span: 2 }),
      s("Acc_Emp_ID", "Received By", { type: "select", lookup: "employee" }),
      s("G_Total", "Total Amount", { type: "money", readOnly: true }),
      s("Posted", "Posted", { type: "checkbox" }),
      s("Descs", "Remarks", { type: "textarea", span: 3 }),
    ],
    detailTable: "Purchase_Invoice_Detail",
    detailFk: "P_Inv_ID",
    detailFields: [
      s("Acc_Item_Pur_ID", "Item", { type: "select", lookup: "purchaseItem" }),
      s("Godown_ID", "Godown", { type: "select", lookup: "godown", defaultValue: 1 }),
      s("Qty", "Qty", { type: "number" }),
      s("Qty_Weight", "Weight", { type: "number" }),
      s("Rate", "Rate", { type: "money" }),
      s("Descs", "Remarks"),
    ],
    amount: { qty: "Qty", rate: "Rate", total: "Amount" },
  },

  purchaseReturn: {
    title: "Purchase Return",
    caption: "Purchase Return: Select or create a new return...",
    headerTable: "Purchase_Return",
    headerPk: "PR_Inv_ID",
    headerDateCol: "PR_Date",
    headerFields: [
      s("PR_Inv_ID", "Return No"),
      s("PR_Date", "Return Date", { type: "date" }),
      s("P_Inv_ID", "Purchase Invoice", { span: 2 }),
      s("Acc_Emp_ID", "Returned By", { type: "select", lookup: "employee" }),
      s("G_Total", "Total Amount", { type: "money", readOnly: true }),
      s("Posted", "Posted", { type: "checkbox" }),
      s("Descs", "Remarks", { type: "textarea", span: 3 }),
    ],
    detailTable: "Purchase_Return_Detail",
    detailFk: "PR_Inv_ID",
    detailFields: [
      s("Acc_Item_Pur_ID", "Item", { type: "select", lookup: "purchaseItem" }),
      s("Godown_ID", "Godown", { type: "select", lookup: "godown", defaultValue: 1 }),
      s("PR_Qty", "Qty", { type: "number" }),
      s("PR_Rate", "Rate", { type: "money" }),
      s("Descs", "Remarks"),
    ],
    amount: { qty: "PR_Qty", rate: "PR_Rate", total: "Amount" },
  },

  creditVoucherBank: {
    title: "Voucher Bank",
    caption: "Credit Vouchers: Select or create a new Credit voucher...",
    headerTable: "Credit_Voucher_Bank",
    headerPk: "BC_Voucher_ID",
    headerDateCol: "Voucher_Date",
    headerFields: [
      s("BC_Voucher_ID", "Voucher No"),
      s("Voucher_Date", "Date", { type: "date" }),
      s("Acc_Dr_ID", "Bank A/C", {
        type: "select",
        lookup: "accHead",
        span: 2,
        defaultValue: 1210001,
        picker: { typeId: 12, title: "Chart of Accounts — Select the Bank A/C" },
      }),
      s("Acc_Emp_ID", "Posted By", { type: "select", lookup: "employee", defaultValue: 1 }),
      s("Amount", "Amount", { type: "money", readOnly: true }),
      s("ChkPass_Date", "Cheque Pass Date", { type: "date" }),
      s("Posted", "Posted", { type: "checkbox" }),
      s("Particulars", "Comments", { type: "textarea", span: 3 }),
    ],
    detailTable: "Credit_Voucher_Bank_Detail",
    detailFk: "BC_Voucher_ID",
    serialCol: "Sr_No",
    detailFields: [
      s("Acc_Cr_ID", "Credit A/C", {
        type: "select",
        lookup: "accHead",
        picker: { typeId: 15, title: "Chart of Accounts — Select the Credit A/C" },
      }),
      s("Particulars", "Particular"),
      s("Amount", "Amount", { type: "money" }),
      s("Cheque_No", "Cheque No"),
      s("Cheque_Date", "Cheque Date", { type: "date" }),
      s("Bank_Name", "Bank Name", { type: "select", lookup: "clientBank" }),
      s("Cheque_Type", "Cheque Type"),
    ],
    amount: { total: "Amount" },
  },

  creditVoucherCash: {
    title: "Credit Voucher Cash",
    caption: "Credit Vouchers: Select or create a new Credit voucher...",
    headerTable: "Credit_Voucher_Cash",
    headerPk: "CC_Voucher_ID",
    headerDateCol: "Voucher_Date",
    sidebarEditActions: true,
    resetAfterSave: true,
    initialDetailRow: true,
    headerFields: [
      s("CC_Voucher_ID", "Voucher No", { readOnly: true }),
      s("Voucher_Date", "Date", { type: "date" }),
      s("Acc_Dr_ID", "Debit A/C", {
        type: "select",
        lookup: "accHead",
        span: 2,
        defaultValue: 1110001,
        picker: { typeId: 11, title: "Chart of Accounts — Select the Debit (Cash) A/C" },
      }),
      s("Acc_Emp_ID", "Posted By", { type: "select", lookup: "employee", defaultValue: 1 }),
      s("Amount", "Amount", { type: "money", readOnly: true }),
      s("Posted", "Posted", { type: "checkbox" }),
      s("Particulars", "Comments", { type: "textarea", span: 3 }),
    ],
    detailTable: "Credit_Voucher_Cash_Detail",
    detailFk: "CC_Voucher_ID",
    serialCol: "Sr_No",
    detailFields: [
      s("S_Inv_ID", "Linked Invoice", { hidden: true }),
      s("Acc_Cr_ID", "Credit A/C", {
        type: "select",
        lookup: "accountsReceivable",
        picker: { typeId: 15, title: "Chart of Accounts — Select the Credit A/C" },
      }),
      s("Amount", "Amount", { type: "money" }),
      s("Particulars", "Particular"),
    ],
    amount: { total: "Amount" },
  },

  debitVoucherBank: {
    title: "Debit Voucher Bank",
    caption: "Receive: Select or create a new voucher...",
    headerTable: "Debit_Voucher_Bank",
    headerPk: "BD_Voucher_ID",
    headerDateCol: "Voucher_Date",
    headerFields: [
      s("BD_Voucher_ID", "Voucher No"),
      s("Voucher_Date", "Date", { type: "date" }),
      s("Acc_Cr_ID", "Credit A/C", { type: "select", lookup: "accHead", span: 2 }),
      s("Acc_Emp_ID", "Employee", { type: "select", lookup: "employee" }),
      s("Amount", "Amount", { type: "money", readOnly: true }),
      s("ChkPass_Date", "Cheque Pass Date", { type: "date" }),
      s("Posted", "Posted", { type: "checkbox" }),
      s("Particulars", "Narration", { type: "textarea", span: 3 }),
    ],
    detailTable: "Debit_Voucher_Bank_Detail",
    detailFk: "BD_Voucher_ID",
    serialCol: "Sr_No",
    detailFields: [
      s("Acc_Dr_ID", "Debit A/C", { type: "select", lookup: "accHead" }),
      s("Amount", "Amount", { type: "money" }),
      s("Cheque_No", "Cheque No"),
      s("Cheque_Date", "Cheque Date", { type: "date" }),
      s("Bank_Name", "Bank Name", { type: "select", lookup: "clientBank" }),
      s("Cheque_Type", "Cheque Type"),
      s("Particulars", "Particulars"),
    ],
    amount: { total: "Amount" },
  },

  debitVoucherCash: {
    title: "Debit Voucher Cash",
    caption: "Receive: Select or create a new voucher...",
    headerTable: "Debit_Voucher_Cash",
    headerPk: "CD_Voucher_ID",
    headerDateCol: "Voucher_Date",
    headerFields: [
      s("CD_Voucher_ID", "Voucher No"),
      s("Voucher_Date", "Date", { type: "date" }),
      s("Acc_Cr_ID", "Credit A/C", { type: "select", lookup: "accHead", span: 2 }),
      s("Acc_Emp_ID", "Employee", { type: "select", lookup: "employee" }),
      s("Amount", "Amount", { type: "money" }),
      s("Posted", "Posted", { type: "checkbox" }),
      s("Particulars", "Narration", { type: "textarea", span: 3 }),
    ],
    detailTable: "Debit_Voucher_Cash_Detail",
    detailFk: "CD_Voucher_ID",
    serialCol: "Sr_No",
    detailFields: [
      s("Acc_Dr_ID", "Debit A/C", { type: "select", lookup: "accHead" }),
      s("Amount", "Amount", { type: "money" }),
      s("Particulars", "Particulars"),
    ],
    amount: { total: "Amount" },
  },

  journalVoucher: {
    title: "Journal Voucher",
    caption: "Journal: Select or create a new voucher...",
    headerTable: "Journal_Voucher",
    headerPk: "JV_Vouchar_ID",
    headerDateCol: "Voucher_Date",
    headerFields: [
      s("JV_Vouchar_ID", "Voucher No"),
      s("Voucher_Date", "Date", { type: "date" }),
      s("Acc_Emp_ID", "Employee", { type: "select", lookup: "employee" }),
      s("Posted", "Posted", { type: "checkbox" }),
      s("Particulars", "Narration", { type: "textarea", span: 3 }),
    ],
    detailTable: "Journal_Voucher_Detail",
    detailFk: "JV_Vouchar_ID",
    serialCol: "Sr_No",
    detailFields: [
      s("Acc_Head_ID", "Account", { type: "select", lookup: "accHead" }),
      s("DR_Amt", "Debit", { type: "money" }),
      s("CR_Amt", "Credit", { type: "money" }),
      s("S_Inv_ID", "Sales Invoice"),
      s("Particulars", "Particulars"),
    ],
  },

  yearEndDiscount: {
    title: "Year End Discount",
    caption: "Discount: Select or create a new discount...",
    headerTable: "Year_End_Discount",
    headerPk: "DisYearEnd_ID",
    headerDateCol: "Dis_Date",
    headerFields: [
      s("DisYearEnd_ID", "Discount No"),
      s("Dis_Date", "Date", { type: "date" }),
      s("Acc_Cus_ID", "Customer", { type: "select", lookup: "customer", span: 2 }),
      s("FiscalYear_ID", "Fiscal Year", { type: "select", lookup: "fiscal" }),
      s("Acc_Emp_ID", "Employee", { type: "select", lookup: "employee" }),
      s("J_Total", "Total", { type: "money", readOnly: true }),
      s("Posted", "Posted", { type: "checkbox" }),
      s("Descs", "Remarks", { type: "textarea", span: 3 }),
    ],
    detailTable: "Year_End_Discount_Detail",
    detailFk: "DisYearEnd_ID",
    detailFields: [
      s("Acc_Item_Sales_ID", "Item", { type: "select", lookup: "salesItem" }),
      s("Dis_Percent", "Percent", { type: "number" }),
      s("Dis_Amt", "Amount", { type: "money" }),
      s("Descs", "Remarks"),
    ],
    amount: { total: "Dis_Amt" },
  },

  adjustmentVoucher: {
    title: "Adjustment Voucher",
    caption: "Adjustment: Select or create a new voucher...",
    headerTable: "Mat_Adj_Voucher",
    headerPk: "Adj_Vouchar_ID",
    headerDateCol: "Adj_Voucher_Date",
    headerFields: [
      s("Adj_Vouchar_ID", "Voucher No"),
      s("Adj_Voucher_Date", "Date", { type: "date" }),
      s("Acc_Emp_ID", "Employee", { type: "select", lookup: "employee" }),
      s("Status", "Status"),
      s("Posted", "Posted", { type: "checkbox" }),
      s("Particulars", "Particulars", { type: "textarea", span: 3 }),
    ],
    detailTable: "Mat_Adj_Voucher_Detail",
    detailFk: "Adj_Vouchar_ID",
    serialCol: "Sr_No",
    detailFields: [
      s("Acc_Item_ID", "Item", { type: "select", lookup: "purchaseItem" }),
      s("Godown_ID", "Godown", { type: "select", lookup: "godown" }),
      s("Adj_Type_id", "Adjust Type", { type: "select", lookup: "adjustType" }),
      s("Adj_Qty", "Qty", { type: "number" }),
      s("Particulars", "Particulars"),
    ],
  },

  finishedProduct: {
    title: "Finished Product",
    caption: "Production: Select or create a new finished product entry...",
    headerTable: "Finished_Product",
    headerPk: "Finished_Prd_ID",
    headerDateCol: "Prd_Date",
    headerFields: [
      s("Finished_Prd_ID", "Entry No"),
      s("Prd_Date", "Date", { type: "date" }),
      s("Acc_Emp_ID", "Employee", { type: "select", lookup: "employee" }),
      s("Posted", "Posted", { type: "checkbox" }),
      s("Descs", "Remarks", { type: "textarea", span: 3 }),
    ],
    detailTable: "Finished_Product_Detail",
    detailFk: "Finished_Prd_ID",
    detailFields: [
      s("Acc_Sales_Item_ID", "Finished Item", { type: "select", lookup: "salesItem" }),
      s("RGoods_Godown_ID", "From Godown", { type: "select", lookup: "godown", defaultValue: 1 }),
      s("FGoods_Godown_ID", "To Godown", { type: "select", lookup: "godown", defaultValue: 1 }),
      s("Rcv_Qty", "Received Qty", { type: "number" }),
      s("Qty_Packs", "Packs", { type: "number" }),
      s("Descs", "Remarks"),
    ],
  },
};

/* Aliases that reuse a voucher form under a different menu caption. */
TRANSACTIONS.billsPayCash = {
  ...TRANSACTIONS.debitVoucherCash,
  title: "Bills Pay Cash",
  caption: "Pay: Select or create a new bill payment...",
};
TRANSACTIONS.billsPayBank = {
  ...TRANSACTIONS.debitVoucherBank,
  title: "Bills Pay Bank",
  caption: "Pay: Select or create a new bill payment...",
};
TRANSACTIONS.paymentReceiveCash = {
  ...TRANSACTIONS.creditVoucherCash,
  title: "Payment Receive Cash",
  caption: "Receive: Select or create a new receipt...",
};
TRANSACTIONS.paymentReceiveBank = {
  ...TRANSACTIONS.creditVoucherBank,
  title: "Payment Receive Bank",
  caption: "Receive: Select or create a new receipt...",
};
