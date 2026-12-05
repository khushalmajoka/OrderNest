import * as XLSX from "xlsx";

// The report as an Excel file: one sheet for the numbers, one for each period, product and person.
// Money is a number, so Excel can add it up.
export const downloadReportExcel = (report) => {
  const money = report.summary.sales !== undefined;
  const wb = XLSX.utils.book_new();
  const summary = [
    ["From", report.from],
    ["To", report.to],
    ["Orders", report.summary.orders],
    ["Delivered", report.summary.delivered],
    ["Cancelled or closed", report.summary.cancelled],
    ...(money
      ? [
          ["Sales", report.summary.sales],
          ["Advance received", report.summary.advance],
          ["Balance to collect", report.summary.balance],
          ["Average order", Math.round(report.summary.average)],
        ]
      : []),
  ];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([["Report", ""], ...summary]), "Summary");
  const periods = [["Period", "Orders", ...(money ? ["Sales"] : [])], ...report.series.map((p) => [p.date, p.orders, ...(money ? [p.sales] : [])])];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(periods), "By period");
  const products = [["Product", "Quantity", ...(money ? ["Sales"] : [])], ...report.topProducts.map((p) => [p.name, p.quantity, ...(money ? [p.sales] : [])])];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(products), "Top products");
  const people = [["Order executive", "Orders", ...(money ? ["Sales"] : [])], ...report.byExecutive.map((p) => [p.name, p.orders, ...(money ? [p.sales] : [])])];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(people), "By person");
  XLSX.writeFile(wb, `report-${report.from}-to-${report.to}.xlsx`);
};
