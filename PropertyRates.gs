// Apps Script mein nayi file banakar paste karein. Delete function jaan-boojhkar nahi hai.
function rateSheet_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet(); // standalone script ho to openById use karein
  var sh = ss.getSheetByName('PropertyRates');
  if (!sh) {
    sh = ss.insertSheet('PropertyRates');
    sh.appendRow(['id', 'name', 'type', 'rate', 'unit', 'lat', 'lng', 'date', 'addedBy']);
  }
  return sh;
}

function addRate_(r, email) {
  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    var sh = rateSheet_();
    var ids = sh.getDataRange().getValues().map(function (row) { return String(row[0]); });
    if (ids.indexOf(String(r.id)) === -1) {
      var safe = function (v) { v = String(v); return /^[=+\-@]/.test(v) ? "'" + v : v; };
      sh.appendRow([safe(r.id), safe(r.name), safe(r.type), Number(r.rate), safe(r.unit), Number(r.lat), Number(r.lng), safe(r.date), email]);
    }
    return { ok: true, saved: true };
  } finally {
    lock.releaseLock();
  }
}

function listRates_() {
  var rows = rateSheet_().getDataRange().getValues().slice(1);
  return { ok: true, rates: rows.map(function (x) {
    return { id: String(x[0]), name: String(x[1]), type: String(x[2]), rate: Number(x[3]), unit: String(x[4]), lat: Number(x[5]), lng: Number(x[6]), date: x[7] instanceof Date ? x[7].toISOString() : String(x[7]) };
  }) };
}
