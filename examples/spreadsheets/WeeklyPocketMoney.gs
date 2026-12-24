/** @OnlyCurrentDoc */

// Paste into the Apps Script editor of a converted Pocket-Money.xlsx copy.
function addWeeklyPocketMoney() {
  const lock = LockService.getDocumentLock();
  lock.waitLock(30000);
  try {
    const book = SpreadsheetApp.getActiveSpreadsheet();
    const summary = book.getSheetByName('Summary');
    const ledger = book.getSheetByName('Transactions');
    if (!summary || !ledger || summary.getRange('A3').getValue() !== 'Weekly amount' ||
        ledger.getRange('I1').getValue() !== 'Week starting') {
      throw new Error('Check the Pocket Money template and column headings.');
    }

    const [names, , amounts] = summary.getRange('B1:G3').getValues();
    const headers = ledger.getRange('B1:G1').getValues()[0];
    const credits = amounts.map((amount, i) => {
      if (amount === '' || amount === 0) return '';
      if (!Number.isFinite(amount) || amount < 0 ||
          Math.abs(Math.round(amount * 100) / 100 - amount) > 1e-9) {
        throw new Error('Use a positive number with up to two decimal places, zero or a blank in row 3.');
      }
      if (typeof names[i] !== 'string' || !names[i].trim() || headers[i] !== names[i] ||
          names.indexOf(names[i]) !== names.lastIndexOf(names[i])) {
        throw new Error('Check for missing, duplicate or mismatched names in row 1.');
      }
      return amount;
    });
    if (credits.every(value => value === '')) return;

    // Use the sheet's calendar date. UTC arithmetic avoids daylight saving shifts.
    const today = Utilities.formatDate(new Date(), book.getSpreadsheetTimeZone(), 'yyyy-MM-dd');
    const monday = new Date(today + 'T00:00:00Z');
    monday.setUTCDate(monday.getUTCDate() - (monday.getUTCDay() + 6) % 7);
    const marker = 'Week of ' + monday.toISOString().slice(0, 10);
    const last = ledger.getLastRow();
    if (last > 1 && ledger.getRange(2, 9, last - 1, 1).getValues().some(([key]) => key === marker)) {
      return;
    }

    // One append records both the credits and their retry marker.
    ledger.appendRow([today, ...credits, 'Weekly pocket money', marker]);
    SpreadsheetApp.flush();
  } finally {
    lock.releaseLock();
  }
}
