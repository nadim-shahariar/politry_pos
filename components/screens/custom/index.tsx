"use client";

import MasterDetailScreen from "../MasterDetailScreen";
import SetupScreen from "../SetupScreen";
import ChartOfAccountsScreen from "../ChartOfAccountsScreen";
import DailyDashboardScreen from "./DailyDashboardScreen";
import SalesSummaryScreen from "./SalesSummaryScreen";
import SalesReturnNoteScreen from "./SalesReturnNoteScreen";
import CustomerLedgerScreen from "./CustomerLedgerScreen";
import { TRANSACTIONS } from "@/lib/screens/transactions";
import type { SetupScreen as SetupScreenConfig } from "@/lib/screens";
import {
  AboutScreen,
  BackupScreen,
  ExitScreen,
  LogonScreen,
  OpenScreen,
  RestoreScreen,
  SecurityAccessScreen,
  TempScreen,
} from "./SimpleScreens";

const salesTargetConfig: SetupScreenConfig = {
  kind: "setup",
  table: "Sales_Target",
  title: "Sales Target",
  caption: "Target: Select or create a new target...",
  pk: "Target_ID",
  orderBy: "Target_ID",
  searchOn: ["Descr"],
  fields: [
    { col: "Target_ID", label: "Target No", type: "number" },
    { col: "Acc_Emp_ID", label: "Sales Officer", type: "select", lookup: "employee" },
    { col: "Acc_Item_Sales_ID", label: "Item", type: "select", lookup: "salesItem" },
    { col: "Target_Month_Year", label: "Target Month", type: "date" },
    { col: "Qty", label: "Quantity", type: "number" },
    { col: "Rate", label: "Rate", type: "money" },
    { col: "FiscalYear_ID", label: "Fiscal Year", type: "select", lookup: "fiscal" },
    { col: "T_Date", label: "Date", type: "date" },
    { col: "Descr", label: "Description", type: "textarea", span: 3 },
  ],
  grid: [
    { col: "Target_ID", label: "No" },
    { col: "Acc_Emp_ID", label: "Officer", lookup: "employee", width: 180 },
    { col: "Acc_Item_Sales_ID", label: "Item", lookup: "salesItem", width: 180 },
    { col: "Target_Month_Year", label: "Month", format: "date" },
    { col: "Qty", label: "Qty", align: "right" },
    { col: "Rate", label: "Rate", format: "money", align: "right" },
  ],
};

const storeTransferConfig: SetupScreenConfig = {
  kind: "setup",
  table: "Store_Transfer",
  title: "Store Transfer",
  caption: "Transfer: Select or create a new transfer...",
  pk: "Transfer_ID",
  orderBy: "Transfer_Date",
  searchOn: ["Comments"],
  fields: [
    { col: "Transfer_ID", label: "Transfer ID" },
    { col: "Transfer_Date", label: "Transfer Date", type: "date" },
    { col: "Acc_Item_ID", label: "Item", type: "select", lookup: "salesItem", span: 2 },
    { col: "From_Godown_ID", label: "From Store", type: "select", lookup: "godown" },
    { col: "To_Godown_ID", label: "To Store", type: "select", lookup: "godown" },
    { col: "Transfer_Qty", label: "Transfer Qty", type: "number" },
    { col: "Transfer_Packs", label: "Packs", type: "number" },
    { col: "Acc_Emp_ID", label: "Transfer By", type: "select", lookup: "employee" },
    { col: "Status", label: "Status" },
    { col: "Posted", label: "Posted", type: "checkbox" },
    { col: "Comments", label: "Remarks", type: "textarea", span: 3 },
  ],
  grid: [
    { col: "Transfer_ID", label: "ID" },
    { col: "Transfer_Date", label: "Date", format: "date" },
    { col: "Acc_Item_ID", label: "Item", lookup: "salesItem", width: 200 },
    { col: "From_Godown_ID", label: "From", lookup: "godown" },
    { col: "To_Godown_ID", label: "To", lookup: "godown" },
    { col: "Transfer_Qty", label: "Qty", align: "right" },
  ],
};

type Props = {
  componentKey: string;
  onStatus?: (text: string) => void;
  onOpen?: (menuId: number, title: string) => void;
  onExit?: () => void;
};

export default function CustomScreen({ componentKey, onStatus, onOpen, onExit }: Props) {
  if (componentKey === "salesReturn") return <SalesReturnNoteScreen onStatus={onStatus} />;
  if (TRANSACTIONS[componentKey]) {
    return <MasterDetailScreen config={TRANSACTIONS[componentKey]} onStatus={onStatus} />;
  }

  switch (componentKey) {
    case "chartOfAccounts":
      return <ChartOfAccountsScreen onStatus={onStatus} />;
    case "dailyDashboard":
      return <DailyDashboardScreen onStatus={onStatus} />;
    case "salesSummary":
      return <SalesSummaryScreen onStatus={onStatus} />;
    case "customerLedger":
      return <CustomerLedgerScreen onStatus={onStatus} />;
    case "about":
      return <AboutScreen />;
    case "logon":
      return <LogonScreen />;
    case "exit":
      return <ExitScreen onExit={onExit} />;
    case "open":
      return <OpenScreen onOpen={onOpen} />;
    case "backup":
      return <BackupScreen />;
    case "restore":
      return <RestoreScreen />;
    case "temp":
      return <TempScreen />;
    case "securityAccess":
      return <SecurityAccessScreen />;
    case "salesTarget":
      return <SetupScreen config={salesTargetConfig} onStatus={onStatus} />;
    case "storeTransfer":
      return <SetupScreen config={storeTransferConfig} onStatus={onStatus} />;
    default:
      return (
        <div className="p-5 text-[12px]" style={{ color: "#5a6a78" }}>
          Module “{componentKey}” is not available.
        </div>
      );
  }
}
