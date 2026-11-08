import type { FieldSpec, GridSpec, ScreenConfig, SetupScreen } from "./types";

function f(
  col: string,
  label: string,
  extra: Partial<FieldSpec> = {}
): FieldSpec {
  return { col, label, ...extra };
}

function g(
  col: string,
  label: string,
  extra: Partial<GridSpec> = {}
): GridSpec {
  return { col, label, ...extra };
}

export const CAPTIONS = {
  setup: "Setup: Select or create a new record...",
};

export const REGISTRY: Record<number, ScreenConfig> = {};

function setup(cfg: SetupScreen) {
  return cfg;
}

/* ------------------------------------------------------------------ */
/* List / Setup module                                                 */
/* ------------------------------------------------------------------ */

REGISTRY[6] = setup({
  kind: "setup",
  table: "Department",
  title: "Department Information",
  caption: "Setup: Select or create a new Department...",
  pk: "Dept_ID",
  searchOn: ["Dept_Name", "Location"],
  orderBy: "Dept_ID",
  fields: [f("Dept_ID", "Dept No", { type: "number" }), f("Dept_Name", "Name"), f("Location", "Location")],
  grid: [g("Dept_ID", "Code"), g("Dept_Name", "Description", { width: 260 }), g("Location", "Location")],
});

REGISTRY[7] = setup({
  kind: "setup",
  table: "Designation",
  title: "Designation Information",
  caption: "Setup: Select or create a new Designation...",
  pk: "Desg_ID",
  searchOn: ["Desg_Name"],
  orderBy: "Desg_ID",
  fields: [f("Desg_ID", "Designation No", { type: "number" }), f("Desg_Name", "Name")],
  grid: [g("Desg_ID", "Code"), g("Desg_Name", "Description", { width: 260 })],
});

REGISTRY[8] = setup({
  kind: "setup",
  table: "Country",
  title: "Country Information",
  caption: "Setup: Select or create a new Country...",
  pk: "Country_ID",
  searchOn: ["Country_Name"],
  orderBy: "Country_ID",
  fields: [f("Country_ID", "Country No", { type: "number" }), f("Country_Name", "Name")],
  grid: [g("Country_ID", "Code"), g("Country_Name", "Description", { width: 260 })],
});

REGISTRY[9] = setup({
  kind: "setup",
  table: "Zone_Setup",
  title: "Zone Information",
  caption: "Setup: Select or create a new Zone...",
  pk: "Zone_ID",
  searchOn: ["Zone_Name", "Zone_Group"],
  orderBy: "Zone_ID",
  fields: [
    f("Zone_ID", "Zone ID", { type: "number" }),
    f("Zone_Name", "Zone Name"),
    f("Zone_Group", "Zone Type"),
  ],
  grid: [g("Zone_ID", "Code"), g("Zone_Name", "Description", { width: 260 }), g("Zone_Group", "Type")],
});

const EMPLOYEE_FIELDS: FieldSpec[] = [
  f("Acc_Emp_ID", "Employee No", { type: "number" }),
  f("E_Name", "Name", { span: 2 }),
  f("Pmt_Address", "Permanent Address", { span: 2 }),
  f("Prs_Address", "Present Address", { span: 2 }),
  f("Phone1", "Phone 1"),
  f("Phone2", "Phone 2"),
  f("Phone3", "Phone 3"),
  f("Join_Date", "Joining Date", { type: "date" }),
  f("DOB", "Date Of Birth", { type: "date" }),
  f("Email", "Email", { span: 2 }),
  f("Dept_ID", "Department", { type: "select", lookup: "department" }),
  f("Desg_ID", "Designation", { type: "select", lookup: "designation" }),
  f("Zone_ID", "Zone", { type: "select", lookup: "zone" }),
  f("Manager_ID", "Manager", { type: "select", lookup: "employee" }),
];

REGISTRY[11] = setup({
  kind: "setup",
  table: "Employee",
  title: "Marketing Officer",
  caption: "Employees: Select or create a new Employee...",
  pk: "Acc_Emp_ID",
  searchOn: ["E_Name", "Phone1", "Email"],
  orderBy: "Acc_Emp_ID",
  fields: EMPLOYEE_FIELDS,
  grid: [
    g("Acc_Emp_ID", "Employee No"),
    g("E_Name", "Name", { width: 220 }),
    g("Desg_ID", "Designation", { lookup: "designation" }),
    g("Phone1", "Mobile"),
    g("Zone_ID", "Zone", { lookup: "zone" }),
  ],
});

REGISTRY[12] = { ...(REGISTRY[11] as SetupScreen), title: "Employee List", caption: "Employees: Select or create a new Employee..." };

REGISTRY[13] = setup({
  kind: "setup",
  table: "Bank_Information",
  title: "Bank Information",
  caption: "Setup: Select or create a new Bank...",
  pk: "Bank_Info_ID",
  searchOn: ["Bank_Name", "Branch_Name"],
  orderBy: "Bank_Name",
  fields: [
    f("Bank_Info_ID", "Bank No", { type: "number" }),
    f("Bank_Name", "Bank Name", { span: 2 }),
    f("Branch_Name", "Branch Name", { span: 2 }),
    f("Address", "Address", { span: 2 }),
    f("Phone1", "Phone 1"),
    f("Phone2", "Phone 2"),
    f("Fax", "Fax"),
    f("Email", "Email", { span: 2 }),
    f("Web", "Website"),
    f("Descr", "Remarks", { type: "textarea", span: 3 }),
  ],
  grid: [
    g("Bank_Info_ID", "Code"),
    g("Bank_Name", "Description", { width: 240 }),
    g("Branch_Name", "Branch"),
  ],
});

REGISTRY[14] = setup({
  kind: "setup",
  table: "Transport",
  title: "Transport Information",
  caption: "Setup: Select or create a new Transport...",
  pk: "Transport_Id",
  searchOn: ["Transport_Name", "Contact_person"],
  orderBy: "Transport_Name",
  fields: [
    f("Transport_Id", "Transport ID"),
    f("Transport_Name", "Transport Name", { span: 2 }),
    f("Transport_Address", "Address", { span: 2 }),
    f("Country_Id", "Country"),
    f("Phone1", "Phone 1"),
    f("Phone2", "Phone 2"),
    f("Mobile", "Mobile"),
    f("Contact_person", "Contact Person"),
    f("Fax", "Fax"),
    f("Email", "Email", { span: 2 }),
  ],
  grid: [
    g("Transport_Id", "Code"),
    g("Transport_Name", "Description", { width: 240 }),
    g("Mobile", "Mobile"),
  ],
});

REGISTRY[15] = setup({
  kind: "setup",
  table: "Adjust_Type",
  title: "Adjust Type Information",
  caption: "Setup: Select or create a new Adjust Type...",
  pk: "Adjust_Type_ID",
  searchOn: ["Adjust_Type_Name"],
  orderBy: "Adjust_Type_ID",
  fields: [
    f("Adjust_Type_ID", "Adjust No", { type: "number" }),
    f("Adjust_Status", "Status"),
    f("Adjust_Type_Name", "Description", { span: 2 }),
  ],
  grid: [g("Adjust_Type_ID", "Code"), g("Adjust_Type_Name", "Description", { width: 240 }), g("Adjust_Status", "Status")],
});

REGISTRY[16] = setup({
  kind: "setup",
  table: "Mat_Type",
  title: "Material Type",
  caption: "Setup: Select or create a new type...",
  pk: "Mat_Type_ID",
  searchOn: ["Type_Name"],
  orderBy: "Mat_Type_ID",
  fields: [
    f("Mat_Type_ID", "Type No", { type: "number" }),
    f("Type_Name", "Name", { span: 2 }),
    f("Descr", "Description", { span: 2 }),
  ],
  grid: [g("Mat_Type_ID", "Code"), g("Type_Name", "Description", { width: 240 })],
});

REGISTRY[17] = setup({
  kind: "setup",
  table: "Mes_Type",
  title: "Measurement Type",
  caption: "Setup: Select or create a new measurement...",
  pk: "Mes_Type_ID",
  searchOn: ["Mes_Name"],
  orderBy: "Mes_Type_ID",
  fields: [
    f("Mes_Type_ID", "Measurement No", { type: "number" }),
    f("Mes_Name", "Name", { span: 2 }),
    f("Descr", "Description", { span: 2 }),
  ],
  grid: [g("Mes_Type_ID", "Code"), g("Mes_Name", "Description", { width: 240 })],
});

const PURCHASE_ITEM_FIELDS: FieldSpec[] = [
  f("Acc_Item_Pur_ID", "Item No", { type: "number" }),
  f("P_Item_Name", "Item Name", { span: 2 }),
  f("Mat_Type_ID", "Material Type", { type: "select", lookup: "matType" }),
  f("Mes_Type_ID", "Measurement", { type: "select", lookup: "mesType" }),
  f("Purchase_Price", "Purchase Price", { type: "money" }),
  f("OP_Bal_Qty", "Opening Qty", { type: "number" }),
  f("OP_Bal_Amt", "Opening Amount", { type: "money" }),
  f("OP_Date", "Opening Date", { type: "date" }),
  f("Godown_ID", "Godown", { type: "select", lookup: "godown" }),
  f("Weight_Per_Drum", "Weight Per Drum", { type: "number" }),
  f("Weight_Mes_Type_ID", "Weight Measurement", { type: "select", lookup: "mesType" }),
  f("Re_Order_Lebel", "Re-Order Level", { type: "number" }),
  f("Descr", "Description", { type: "textarea", span: 3 }),
];

REGISTRY[18] = setup({
  kind: "setup",
  table: "Purchase_Item",
  title: "Material",
  caption: "Setup: Select or create a new Material...",
  pk: "Acc_Item_Pur_ID",
  searchOn: ["P_Item_Name", "Descr"],
  orderBy: "Acc_Item_Pur_ID",
  fields: PURCHASE_ITEM_FIELDS,
  grid: [
    g("Acc_Item_Pur_ID", "Item No"),
    g("P_Item_Name", "Item Name", { width: 220 }),
    g("Mat_Type_ID", "Type", { lookup: "matType" }),
    g("Mes_Type_ID", "Unit", { lookup: "mesType" }),
    g("Purchase_Price", "Price", { format: "money", align: "right" }),
  ],
});

REGISTRY[19] = setup({
  kind: "setup",
  table: "Godown",
  title: "Godowns Information",
  caption: "Setup: Select or create a new Godown...",
  pk: "Godown_ID",
  searchOn: ["Godown_Name", "Godown_Location"],
  orderBy: "Godown_ID",
  fields: [
    f("Godown_ID", "Godown Code", { type: "number" }),
    f("Godown_Name", "Name", { span: 2 }),
    f("Godown_Location", "Location", { span: 2 }),
    f("Godown_Status", "Status"),
  ],
  grid: [g("Godown_ID", "Code"), g("Godown_Name", "Name", { width: 220 }), g("Godown_Location", "Location")],
});

REGISTRY[20] = setup({
  kind: "setup",
  table: "Fiscal_Year",
  title: "Fiscal Setup",
  caption: "Setup: Select or create a new Fiscal Year...",
  pk: "FiscalYear_ID",
  searchOn: ["FiscalYear_Name"],
  orderBy: "FiscalYear_ID",
  fields: [
    f("FiscalYear_ID", "Fiscal Year", { type: "number" }),
    f("FiscalYear_Name", "Name", { span: 2 }),
    f("Start_Date", "From Date", { type: "date" }),
    f("End_Date", "To Date", { type: "date" }),
  ],
  grid: [
    g("FiscalYear_ID", "Code"),
    g("FiscalYear_Name", "Name", { width: 200 }),
    g("Start_Date", "From Date", { format: "date" }),
    g("End_Date", "To Date", { format: "date" }),
  ],
});

REGISTRY[129] = setup({
  kind: "setup",
  table: "ClientBankName",
  title: "Client Bank Name",
  caption: "Client Bank Name Setup: Select or create a new bank...",
  pk: "ClientBankNo",
  searchOn: ["ClientBankName"],
  orderBy: "ClientBankNo",
  fields: [
    f("ClientBankNo", "Bank Code No", { type: "number" }),
    f("ClientBankName", "Name", { span: 2 }),
  ],
  grid: [g("ClientBankNo", "Code"), g("ClientBankName", "Description", { width: 260 })],
});

/* ------------------------------------------------------------------ */
/* Vendor module                                                       */
/* ------------------------------------------------------------------ */

REGISTRY[26] = setup({
  kind: "setup",
  table: "Purchase_Item",
  title: "Raw Material",
  caption: "Purchase Item: Select or create a new item...",
  pk: "Acc_Item_Pur_ID",
  searchOn: ["P_Item_Name", "Descr"],
  orderBy: "Acc_Item_Pur_ID",
  fields: PURCHASE_ITEM_FIELDS,
  grid: [
    g("Acc_Item_Pur_ID", "Item No"),
    g("P_Item_Name", "Item Name", { width: 220 }),
    g("Mat_Type_ID", "Type", { lookup: "matType" }),
    g("Mes_Type_ID", "Unit", { lookup: "mesType" }),
    g("Purchase_Price", "Price", { format: "money", align: "right" }),
  ],
});

const SALES_ITEM_FIELDS: FieldSpec[] = [
  f("Acc_Item_Sales_ID", "Item No", { type: "number" }),
  f("S_Item_Name", "Item Name", { span: 2 }),
  f("Mes_Type_ID", "Measurement", { type: "select", lookup: "mesType" }),
  f("Sales_Price", "Sales Price", { type: "money" }),
  f("Cost_Price", "Cost Price", { type: "money" }),
  f("Discount", "Discount", { type: "number" }),
  f("Discount_Report", "Discount (Report)", { type: "number" }),
  f("OP_Bal_Qty", "Opening Qty", { type: "number" }),
  f("OP_Date", "Opening Date", { type: "date" }),
  f("Godown_ID", "Godown", { type: "select", lookup: "godown" }),
  f("Weight_Per_Carton", "Weight Per Carton", { type: "number" }),
  f("Re_Order_Lebel", "Re-Order Level", { type: "number" }),
  f("Descr", "Description", { type: "textarea", span: 3 }),
];

REGISTRY[27] = setup({
  kind: "setup",
  table: "Sales_Item",
  title: "Readymade Product",
  caption: "Sales Item: Select or create a new item...",
  pk: "Acc_Item_Sales_ID",
  searchOn: ["S_Item_Name", "Descr"],
  orderBy: "Acc_Item_Sales_ID",
  fields: SALES_ITEM_FIELDS,
  grid: [
    g("Acc_Item_Sales_ID", "Item No"),
    g("S_Item_Name", "Item Name", { width: 220 }),
    g("Mes_Type_ID", "Unit", { lookup: "mesType" }),
    g("Sales_Price", "Sales Price", { format: "money", align: "right" }),
    g("Cost_Price", "Cost Price", { format: "money", align: "right" }),
  ],
});

REGISTRY[28] = setup({
  kind: "setup",
  table: "Supplier",
  title: "Vendor Information",
  caption: "Setup: Select or create a new vendor...",
  pk: "Acc_Sup_ID",
  searchOn: ["Firm_Name", "Contact_Person", "Phone1"],
  orderBy: "Firm_Name",
  fields: [
    f("Acc_Sup_ID", "Vendor ID", { type: "number" }),
    f("Firm_Name", "Name", { span: 2 }),
    f("Contact_Person", "Contact Person"),
    f("Country_id", "Country", { type: "select", lookup: "country" }),
    f("Address", "Address", { span: 3 }),
    f("Phone1", "Phone"),
    f("Phone2", "Phone 2"),
    f("Phone3", "Phone 3"),
    f("Fax", "Fax"),
    f("Email", "Email"),
    f("Descr", "Remarks", { type: "textarea", span: 3 }),
  ],
  grid: [
    g("Acc_Sup_ID", "Code"),
    g("Firm_Name", "Description", { width: 220 }),
    g("Contact_Person", "Contact"),
    g("Phone1", "Phone"),
  ],
});

/* ------------------------------------------------------------------ */
/* Customer module                                                     */
/* ------------------------------------------------------------------ */

REGISTRY[51] = setup({
  kind: "setup",
  table: "Sales_Item",
  title: "Sales Item",
  caption: "Sales Item: Select or create a new item...",
  pk: "Acc_Item_Sales_ID",
  searchOn: ["S_Item_Name", "Descr"],
  orderBy: "Acc_Item_Sales_ID",
  fields: SALES_ITEM_FIELDS,
  grid: [
    g("Acc_Item_Sales_ID", "Item No"),
    g("S_Item_Name", "Item Name", { width: 220 }),
    g("Mes_Type_ID", "Unit", { lookup: "mesType" }),
    g("Sales_Price", "Sales Price", { format: "money", align: "right" }),
    g("Cost_Price", "Cost Price", { format: "money", align: "right" }),
  ],
});

REGISTRY[52] = setup({
  kind: "setup",
  table: "Customer",
  title: "Customer Information",
  caption: "Customer: Select or create a new customer...",
  pk: "Acc_Cus_ID",
  searchOn: ["Name", "Address", "Phone1"],
  orderBy: "Acc_Cus_ID",
  formColumns: 1,
  gridMinHeight: 170,
  compactForm: true,
  sidebarEditActions: true,
  resetAfterSave: true,
  fields: [
    f("Acc_Emp_ID", "Employee (officer)", {
      type: "select",
      lookup: "employee",
      defaultValue: 1,
      inlineLabel: true,
    }),
    f("Acc_Cus_ID", "Customer No", {
      readOnly: true,
      placeholder: "Assigned on save",
      inlineLabel: true,
      picker: {
        typeId: 15,
        nameColumn: "Name",
        title: "Accounts Receivable — Select an existing customer account",
      },
    }),
    f("Name", "Name", { inlineLabel: true }),
    f("Address", "Address", { inlineLabel: true }),
    f("Phone1", "Phone", { inlineLabel: true }),
    f("Phone2", "Phone 2", { inlineLabel: true }),
    f("Phone3", "Phone 3", { inlineLabel: true }),
    f("Fax", "Fax", { inlineLabel: true }),
    f("Email", "Email", { inlineLabel: true }),
    f("Security_Deposit", "Security Deposit", { type: "money", defaultValue: 0, inlineLabel: true }),
    f("Collateral", "Collateral", { type: "money", defaultValue: 0, inlineLabel: true }),
    f("Credit_Limit", "Credit Limit", { type: "money", defaultValue: 0, inlineLabel: true }),
  ],
  grid: [
    g("Acc_Cus_ID", "Code", { width: 100 }),
    g("Name", "Description", { width: 240 }),
    g("Address", "Address", { width: 280 }),
    g("Phone1", "Phone", { width: 130 }),
    g("Credit_Limit", "Credit Limit", { width: 130, format: "money", align: "right" }),
  ],
});

/* ------------------------------------------------------------------ */
/* Accounts module                                                     */
/* ------------------------------------------------------------------ */

REGISTRY[80] = setup({
  kind: "setup",
  table: "Acc_Head",
  title: "Chart Of Accounts",
  caption: "Accounts: Select or create a new account head...",
  pk: "Acc_Head_ID",
  searchOn: ["First_Lvl", "Second_Lvl", "Third_Lvl", "Forth_Lvl", "Fifth_Lvl"],
  orderBy: "Acc_Head_ID",
  fields: [
    f("Acc_Head_ID", "Account ID", { type: "number" }),
    f("Acc_Type_ID", "Account Type", { type: "number" }),
    f("First_Lvl", "Level 1", { span: 2 }),
    f("Second_Lvl", "Level 2", { span: 2 }),
    f("Third_Lvl", "Level 3", { span: 2 }),
    f("Forth_Lvl", "Level 4", { span: 2 }),
    f("Fifth_Lvl", "Level 5", { span: 2 }),
    f("OP_Bal", "Opening Balance", { type: "money" }),
    f("OP_Date", "Opening Date", { type: "date" }),
    f("Active", "Active", { type: "checkbox" }),
  ],
  grid: [
    g("Acc_Head_ID", "ID"),
    g("First_Lvl", "Account", { width: 220 }),
    g("Second_Lvl", "Sub"),
    g("Third_Lvl", "Group"),
    g("Acc_Type_ID", "Type", { align: "center" }),
    g("OP_Bal", "Opening", { format: "money", align: "right" }),
  ],
});

REGISTRY[81] = setup({
  kind: "setup",
  table: "Acc_Budget",
  title: "Account Budget",
  caption: "Accounts: Select or create a new budget...",
  pk: "Budget_ID",
  searchOn: ["Descr"],
  orderBy: "Budget_ID",
  fields: [
    f("Budget_ID", "Budget ID", { type: "number" }),
    f("Acc_Head_ID", "Account Head", { type: "select", lookup: "accHead", span: 2 }),
    f("Budget_Month_Year", "Month / Year", { type: "date" }),
    f("Amt", "Amount", { type: "money" }),
    f("FiscalYear_ID", "Fiscal Year", { type: "select", lookup: "fiscal" }),
    f("T_Date", "Date", { type: "date" }),
    f("Descr", "Description", { span: 3 }),
  ],
  grid: [
    g("Budget_ID", "ID"),
    g("Acc_Head_ID", "Account Head", { lookup: "accHead", width: 260 }),
    g("Budget_Month_Year", "Month/Year", { format: "date" }),
    g("Amt", "Amount", { format: "money", align: "right" }),
  ],
});

REGISTRY[118] = setup({
  kind: "setup",
  table: "Security_User_Type",
  title: "Security User Type",
  caption: "Setup: Select or create a new user type...",
  pk: "User_Type_ID",
  searchOn: ["User_Type_Name"],
  orderBy: "User_Type_ID",
  fields: [
    f("User_Type_ID", "User Type ID", { type: "number" }),
    f("User_Type_Name", "Name", { span: 2 }),
    f("Status", "Status"),
  ],
  grid: [g("User_Type_ID", "Code"), g("User_Type_Name", "Description", { width: 240 }), g("Status", "Status")],
});
