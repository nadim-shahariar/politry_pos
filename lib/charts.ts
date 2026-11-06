export type ChartDef = {
  title: string;
  xLabel: string;
  yLabel: string;
  sql: string;
  series: { key: string; label: string }[];
};

export const CHARTS: Record<string, ChartDef> = {
  salesMonthWise: {
    title: "Sales (Month Wise)",
    xLabel: "Month Serial",
    yLabel: "Sales Amount",
    series: [{ key: "value", label: "Sales Amount" }],
    sql: `SELECT CONVERT(varchar(7), S_Inv_date, 120) AS label, SUM(G_Total) AS value
          FROM Sales_Invoice
          GROUP BY CONVERT(varchar(7), S_Inv_date, 120)
          HAVING SUM(G_Total) IS NOT NULL
          ORDER BY label`,
  },
  salesProductWise: {
    title: "Sales (Product Wise)",
    xLabel: "Product",
    yLabel: "Sales Amount",
    series: [{ key: "value", label: "Sales Amount" }],
    sql: `SELECT TOP 15 I.S_Item_Name AS label, SUM(D.Qty * D.Sales_Price) AS value
          FROM Sales_Invoice_detail D
          JOIN Sales_Item I ON D.Acc_Item_Sales_ID = I.Acc_Item_Sales_ID
          GROUP BY I.S_Item_Name
          ORDER BY value DESC`,
  },
  arZoneWise: {
    title: "Accounts Receivable (Zone Wise)",
    xLabel: "Zone",
    yLabel: "Outstanding",
    series: [{ key: "value", label: "Current Outstanding" }],
    sql: `SELECT Z.Zone_Name AS label, SUM(O.Current_Outstanding) AS value
          FROM tmpTable_Current_Outstanding O
          JOIN Zone_Setup Z ON O.Zone_ID = Z.Zone_ID
          GROUP BY Z.Zone_Name ORDER BY value DESC`,
  },
  budgetActualProduct: {
    title: "Sales Budget & Actual (Product Wise)",
    xLabel: "Product",
    yLabel: "Quantity",
    series: [
      { key: "target", label: "Budget Qty" },
      { key: "actual", label: "Actual Qty" },
    ],
    sql: `SELECT TOP 12 I.S_Item_Name AS label,
                 ISNULL(T.tq, 0) AS target, ISNULL(A.aq, 0) AS actual
          FROM Sales_Item I
          LEFT JOIN (SELECT Acc_Item_Sales_ID, SUM(Qty) AS tq FROM Sales_Target GROUP BY Acc_Item_Sales_ID) T
                 ON T.Acc_Item_Sales_ID = I.Acc_Item_Sales_ID
          LEFT JOIN (SELECT Acc_Item_Sales_ID, SUM(Qty) AS aq FROM Sales_Invoice_detail GROUP BY Acc_Item_Sales_ID) A
                 ON A.Acc_Item_Sales_ID = I.Acc_Item_Sales_ID
          WHERE T.tq IS NOT NULL OR A.aq IS NOT NULL
          ORDER BY ISNULL(A.aq,0) DESC`,
  },
  budgetActualZone: {
    title: "Sales Budget & Actual (Zone Wise)",
    xLabel: "Zone",
    yLabel: "Amount",
    series: [
      { key: "budget", label: "Budget Amount" },
      { key: "actual", label: "Actual Amount" },
    ],
    sql: `SELECT Zone_Name AS label, [Budget Amount] AS budget, [Actual Amount] AS actual
          FROM Graph_Sales_B_A_ZoneWise ORDER BY actual DESC`,
  },
  productWiseSalesGraph: {
    title: "Product Wise Sales",
    xLabel: "Product",
    yLabel: "Sales Quantity",
    series: [{ key: "value", label: "Sales Qty" }],
    sql: `SELECT TOP 15 I.S_Item_Name AS label, SUM(D.Qty) AS value
          FROM Sales_Invoice_detail D
          JOIN Sales_Item I ON D.Acc_Item_Sales_ID = I.Acc_Item_Sales_ID
          GROUP BY I.S_Item_Name ORDER BY value DESC`,
  },
};
