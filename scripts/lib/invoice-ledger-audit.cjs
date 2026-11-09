function auditInvoiceLedger(headers, lines, postings) {
  const cents = value => Math.round(Number(value || 0) * 100);
  return headers.map(header => {
    const source = lines.filter(row => row.S_Inv_ID === header.S_Inv_ID);
    const ledger = postings.filter(row => row.Voucher_ID === header.S_Inv_ID);
    const expectedGross = source.reduce((sum, row) => sum + cents(row.Gross), 0);
    const expectedNet = source.reduce((sum, row) => sum + cents(row.Net), 0);
    const customerDebit = ledger.filter(row => Number(row.Acc_Head_ID) === Number(header.Acc_Cus_ID))
      .reduce((sum, row) => sum + cents(row.DR) - cents(row.CR), 0);
    const itemCredits = ledger.filter(row => Number(row.Acc_Head_ID) !== Number(header.Acc_Cus_ID));
    const actualCredit = itemCredits.reduce((sum, row) => sum + cents(row.CR) - cents(row.DR), 0);
    const warnings = [];
    if (cents(header.G_Total) !== expectedNet) warnings.push('Invoice header total does not match its detail lines.');
    if (customerDebit !== expectedNet) warnings.push('Customer ledger debit does not match invoice net amount.');
    if (actualCredit > expectedGross && itemCredits.length > source.length) {
      warnings.push('Extra sale postings detected: ledger credit exceeds source gross and has more rows than invoice details.');
    }
    return { invoiceId: header.S_Inv_ID, sourceLineCount: source.length,
      salePostingCount: itemCredits.length, expectedAmount: expectedNet / 100,
      customerLedgerAmount: customerDebit / 100, excessCustomerDebit: (customerDebit - expectedNet) / 100,
      warnings };
  });
}
module.exports = { auditInvoiceLedger };
