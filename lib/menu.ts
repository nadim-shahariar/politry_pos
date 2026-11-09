export type MenuNode = {
  id: number;
  caption: string;
  /** Registry key for the screen opened by this node, if it is a leaf. */
  screen?: string;
  children?: MenuNode[];
};

/** Menu tree mirroring the Security_Menu table of the original AccinV Plus app. */
export const MENU: MenuNode[] = [
  { id: 132, caption: "Dashboard" },
  {
    id: 1,
    caption: "File",
    children: [
      { id: 2, caption: "Logon", screen: "logon" },
      { id: 3, caption: "Open", screen: "open" },
      { id: 4, caption: "Exit", screen: "exit" },
    ],
  },
  {
    id: 5,
    caption: "List",
    children: [
      { id: 6, caption: "Department" },
      { id: 7, caption: "Designation" },
      { id: 8, caption: "Country" },
      { id: 9, caption: "Zone" },
      {
        id: 10,
        caption: "Employee",
        children: [
          { id: 11, caption: "Marketing Officer" },
          { id: 12, caption: "Employee List" },
        ],
      },
      { id: 13, caption: "Bank" },
      { id: 14, caption: "Transport" },
      { id: 15, caption: "Adjust Type" },
      { id: 16, caption: "Material Type" },
      { id: 17, caption: "Measurement Type" },
      { id: 18, caption: "Material" },
      { id: 19, caption: "Godowns" },
      { id: 20, caption: "Fiscal" },
      {
        id: 21,
        caption: "Reports",
        children: [
          { id: 22, caption: "Employee List" },
          { id: 23, caption: "Bank List" },
        ],
      },
      { id: 129, caption: "Client Bank Name" },
    ],
  },
  {
    id: 24,
    caption: "Vendor",
    children: [
      {
        id: 25,
        caption: "Purchase Item",
        children: [
          { id: 26, caption: "Raw Material" },
          { id: 27, caption: "Readymade Product" },
        ],
      },
      { id: 28, caption: "Vendors" },
      { id: 29, caption: "Purchase Order" },
      { id: 30, caption: "Purchase Invoice" },
      { id: 31, caption: "Purchase Return" },
      {
        id: 32,
        caption: "Bills Pay",
        children: [
          { id: 33, caption: "Cash" },
          { id: 34, caption: "Bank" },
        ],
      },
      {
        id: 35,
        caption: "Reports",
        children: [
          { id: 36, caption: "Vendor List" },
          { id: 37, caption: "Purchase Item List" },
          { id: 38, caption: "Purchase Order (P.O.)" },
          { id: 39, caption: "Purchase Order Material List" },
          { id: 40, caption: "Purchase Transection" },
          { id: 41, caption: "Purchase Invoice Details" },
          { id: 42, caption: "Product Wise Purchase" },
          { id: 43, caption: "Vendor Wise Purchase" },
          { id: 44, caption: "Vendor Balance" },
          { id: 45, caption: "Purchase Return" },
        ],
      },
      {
        id: 46,
        caption: "Production",
        children: [
          { id: 47, caption: "Finished Product" },
          { id: 48, caption: "Report" },
          { id: 49, caption: "Finish Product Mixing Info" },
        ],
      },
    ],
  },
  {
    id: 50,
    caption: "Customer",
    children: [
      { id: 51, caption: "Sales Item" },
      { id: 52, caption: "Customer" },
      { id: 53, caption: "Sales Target" },
      { id: 54, caption: "Sales Invoice" },
      { id: 55, caption: "Sales Return" },
      { id: 56, caption: "Year End Discount" },
      {
        id: 57,
        caption: "Payment Receive",
        children: [
          { id: 58, caption: "Cash" },
          { id: 59, caption: "Bank" },
        ],
      },
      {
        id: 60,
        caption: "Reports",
        children: [
          { id: 130, caption: "Customer Ledger" },
          { id: 131, caption: "Sales & Due Summary" },
          { id: 61, caption: "Customer List" },
          { id: 62, caption: "Sales Items List" },
          { id: 63, caption: "Sales Transection" },
          { id: 64, caption: "Sales Invoice" },
          { id: 65, caption: "Challan" },
          { id: 66, caption: "Sales Invoice Details" },
          { id: 67, caption: "Sales Return" },
          { id: 68, caption: "Sales Target" },
          { id: 69, caption: "Sales Price History" },
          { id: 70, caption: "Sales Budget" },
          { id: 71, caption: "Aging Report" },
          { id: 72, caption: "Contribution Margin" },
          { id: 73, caption: "Marketing Officer Dues" },
          { id: 74, caption: "Customer Balance" },
          { id: 75, caption: "Customer Wise Sales" },
          { id: 76, caption: "Product Wise Sales" },
          { id: 77, caption: "Product Wise Sales Qty" },
          { id: 78, caption: "Product Wise Bonus" },
        ],
      },
    ],
  },
  {
    id: 79,
    caption: "Accounts",
    children: [
      { id: 80, caption: "Chart Of Accounts" },
      { id: 81, caption: "Account Budget" },
      { id: 82, caption: "Credit Voucher Bank" },
      { id: 83, caption: "Credit Voucher Cash" },
      { id: 84, caption: "Debit Voucher Bank" },
      { id: 85, caption: "Debit Voucher Cash" },
      { id: 86, caption: "Journal Voucher" },
      {
        id: 87,
        caption: "Reports",
        children: [
          { id: 88, caption: "Chart of Accounts" },
          { id: 89, caption: "Accounts Ledger" },
          { id: 90, caption: "Cash & Bank Book" },
          { id: 91, caption: "Voucher Transaction" },
          { id: 92, caption: "Accounts Payable" },
          { id: 93, caption: "Accounts Receivable" },
          { id: 94, caption: "Accounts Budget" },
          { id: 95, caption: "Trial Balance" },
          { id: 96, caption: "Trading - Profit & Loss Account" },
          { id: 97, caption: "Balance Sheet" },
        ],
      },
    ],
  },
  {
    id: 98,
    caption: "Inventory",
    children: [
      { id: 99, caption: "Adjustment Voucher" },
      { id: 100, caption: "Store Transfer" },
      {
        id: 101,
        caption: "Reports",
        children: [
          { id: 102, caption: "Daily Goods Status" },
          { id: 103, caption: "Raw Material Stock" },
          { id: 104, caption: "Store Ledger" },
          { id: 105, caption: "Finished Product Stock" },
        ],
      },
    ],
  },
  {
    id: 106,
    caption: "Graph Report",
    children: [
      { id: 107, caption: "Sales (Month Wise)" },
      { id: 108, caption: "Sales (Product Wise)" },
      { id: 109, caption: "Accounts Receivable (Zone Wise)" },
      { id: 110, caption: "Sales Budget & Actual (Product Wise)" },
      { id: 111, caption: "Sales Budget & Actual (Zone Wise)" },
      {
        id: 112,
        caption: "Management Report",
        children: [
          { id: 113, caption: "Progress Report" },
          { id: 114, caption: "Product Wise Sales" },
        ],
      },
    ],
  },
  {
    id: 115,
    caption: "Tools",
    children: [
      { id: 116, caption: "Security Access Authority Control" },
      { id: 117, caption: "Logon" },
      { id: 118, caption: "Security User Type" },
      { id: 119, caption: "Backup" },
      { id: 120, caption: "Restore" },
      { id: 122, caption: "Temp" },
      {
        id: 123,
        caption: "Marketing",
        children: [
          { id: 124, caption: "Outstanding Details" },
          { id: 125, caption: "Payment Outstanding" },
          { id: 126, caption: "OutStanding Details With Total Paid" },
        ],
      },
    ],
  },
  {
    id: 127,
    caption: "Help",
    children: [{ id: 128, caption: "About" }],
  },
  {
    id: 129,
    caption: "Database Backup",
    screen: "databaseBackupDownload",
  },
];
