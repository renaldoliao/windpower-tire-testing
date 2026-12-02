/**
 * Windpower Books <-> Google Sheet bridge.
 *
 * Lives inside the spreadsheet (Extensions -> Apps Script). The app calls it to
 *   - read the "Bookeeping Windpower" tab (GET), and
 *   - write a sale into that tab in Via's own layout (POST).
 *
 * It only ever touches columns A to J of rows that belong to the invoice it is
 * writing. Column K, colours on existing rows and every other tab are left alone.
 * Setup steps are in apps-script/README.md.
 */

const TAB = 'Bookeeping Windpower'; // tab name, spelled exactly as in the sheet
const FIRST = 3;                     // first data row (row 1 = title, row 2 = headers)
const COLS = 11;                     // A..K are read; A..J are written

/* ---------- entry points ---------- */

// Opening the link in a browser only says the bridge is alive. Data is read with POST, so the key never sits in a URL.
function doGet() {
  return respond(() => ({ ok: true, app: 'windpower-sheet-bridge', tab: TAB }));
}

function readRows() {
  const sh = tab(), last = lastRow(sh);
  const rows = last >= FIRST ? sh.getRange(FIRST, 1, last - FIRST + 1, COLS).getDisplayValues() : [];
  return { ok: true, tab: TAB, first: FIRST, rows: rows };
}

function doPost(e) {
  return respond(() => {
    const body = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    auth(body.key);
    if (body.action === 'read') return readRows();
    const lock = LockService.getDocumentLock();
    lock.waitLock(20000);
    try {
      if (body.action === 'saveSales') {
        // rows in Via's sheet are never deleted: a removed or voided sale is marked VOID where it stands
        const saved = (body.sales || []).map(s => (s.remove || s.void) ? voidSale(s) : saveSale(s));
        SpreadsheetApp.flush();
        return { ok: true, saved: saved };
      }
      throw new Error('Unknown action: ' + body.action);
    } finally {
      lock.releaseLock();
    }
  });
}

/* ---------- writing one invoice ---------- */

// s = { nota:'00708', date:'01-12-26', shop:'Acun', lines:[{type:'7.50-16 WGC29', qty:10, price:1935000}],
//       payment:'due 15-12-26', notes:'trf bella 03/12' | null, void:false }
function saveSale(s) {
  if (!s || !String(s.nota || '').trim()) throw new Error('Sale has no invoice number');
  const sh = tab(), last = lastRow(sh);
  const vals = last >= FIRST ? sh.getRange(FIRST, 1, last - FIRST + 1, 5).getDisplayValues() : [];
  // a changed invoice number updates the same rows: look for the old number first
  let p = s.was ? planRows(vals, Object.assign({}, s, { nota: s.was }), FIRST) : null;
  if (!p || !p.found) p = planRows(vals, s, FIRST);
  const row = p.row;

  if (p.found) {
    // undo merges inside this invoice only, so rows can be added or removed safely
    sh.getRange(row, 1, p.oldLen, COLS).breakApart();
    if (p.newLen > p.oldLen) {
      sh.insertRowsAfter(row + p.oldLen - 1, p.newLen - p.oldLen);
      const t = templates(sh, lastRow(sh));
      sh.getRange(t.cont, 1, 1, COLS).copyFormatToRange(sh, 1, COLS, row + p.oldLen, row + p.newLen - 1);
      clearFills(sh, row + p.oldLen, p.newLen - p.oldLen);
    } else if (p.newLen < p.oldLen) {
      // fewer tire lines than before: empty the spare rows, never delete them
      sh.getRange(row + p.newLen, 1, p.oldLen - p.newLen, COLS).clearContent();
    }
  } else {
    if (row + p.newLen - 1 > sh.getMaxRows()) sh.insertRowsAfter(sh.getMaxRows(), row + p.newLen - 1 - sh.getMaxRows());
    // first row looks like her last invoice's first row, extra tire rows like her last extra tire row
    const t = templates(sh, last);
    sh.getRange(t.head, 1, 1, COLS).copyFormatToRange(sh, 1, COLS, row, row);
    if (p.newLen > 1) sh.getRange(t.cont, 1, 1, COLS).copyFormatToRange(sh, 1, COLS, row + 1, row + p.newLen - 1);
    clearFills(sh, row, p.newLen);
  }

  // invoice number and date stay plain text, so "00708" keeps its zeros and
  // "04-11-25" can never be read as 11 April
  sh.getRange(row, 2, p.newLen, 2).setNumberFormat('@');

  const keepNotes = s.notes === null || s.notes === undefined;
  const oldNotes = keepNotes && p.found ? sh.getRange(row, 10).getDisplayValue() : '';
  const out = buildRows(s, row, p.no);
  if (keepNotes) out[0][9] = oldNotes;
  sh.getRange(row, 1, out.length, 10).setValues(out);

  return { nota: s.nota, row: row, rows: out.length, created: !p.found };
}

// Via's own way: the rows stay, the customer cell says VOID. Nothing else is touched.
function voidSale(s) {
  const sh = tab(), last = lastRow(sh);
  const vals = last >= FIRST ? sh.getRange(FIRST, 1, last - FIRST + 1, 5).getDisplayValues() : [];
  const p = planRows(vals, s.was ? Object.assign({}, s, { nota: s.was }) : s, FIRST);
  if (!p.found) return { nota: s.nota, voided: false };
  // like her own VOIDs: No, Faktur, date and notes stay; customer says VOID;
  // type, qty, price, total and payment are emptied so the Total column no longer counts it
  sh.getRange(p.row, 4).setValue('VOID');
  sh.getRange(p.row, 5, p.oldLen, 5).clearContent();
  return { nota: s.nota, row: p.row, voided: true };
}

// her highlight colours (green = paid, red = problem...) are hers to set, so new rows start with none
function clearFills(sh, row, n) {
  sh.getRange(row, 1, n, COLS).setBackground(null);
}

// rows to copy formatting from: her last invoice's first row, and her last extra-tire row
function templates(sh, last) {
  if (last < FIRST) return { head: FIRST, cont: FIRST };
  const v = sh.getRange(FIRST, 2, last - FIRST + 1, 4).getDisplayValues(); // B..E
  let head = 0, cont = 0;
  for (let i = v.length - 1; i >= 0 && (!head || !cont); i--) {
    const hasB = String(v[i][0]).trim(), hasE = String(v[i][3]).trim();
    if (!head && hasB && hasE) head = FIRST + i;
    if (!cont && !hasB && hasE) cont = FIRST + i;
  }
  head = head || last;
  return { head: head, cont: cont || head };
}

/* ---------- pure helpers (no Sheet calls; tested outside Apps Script) ---------- */

const normNota = v => String(v || '').trim().replace(/^0+/, '');

// Where does this invoice live, how many rows does it take now, and how many will it need?
function planRows(vals, s, first) {
  const want = normNota(s.nota);
  const newLen = s.void ? 1 : Math.max(1, (s.lines || []).length);
  let i = -1;
  for (let r = 0; r < vals.length; r++) if (want && normNota(vals[r][1]) === want) { i = r; break; }
  if (i >= 0) {
    let len = 1;
    while (i + len < vals.length) {
      const v = vals[i + len];
      const blankHead = !String(v[0]).trim() && !String(v[1]).trim() && !String(v[2]).trim() && !String(v[3]).trim();
      if (blankHead && String(v[4]).trim()) len++; else break;
    }
    return { found: true, row: first + i, oldLen: len, newLen: newLen, no: String(vals[i][0]).trim() };
  }
  let max = 0;
  vals.forEach(v => { const x = parseInt(String(v[0]).replace(/\D/g, ''), 10); if (x > max) max = x; });
  return { found: false, row: first + vals.length, oldLen: 0, newLen: newLen, no: String(max + 1) };
}

// The rows exactly as Via types them: first row carries No, Faktur, Tgl, Store and Payment;
// each extra tire type gets its own row underneath with only Type, Qty, Harga, Total.
function buildRows(s, row, no) {
  if (s.void) return [[no, s.nota, s.date || '', 'VOID', '', '', '', '', '', s.notes || '']];
  return (s.lines || []).map((l, k) => {
    const r = row + k;
    return [
      k === 0 ? no : '',
      k === 0 ? s.nota : '',
      k === 0 ? (s.date || '') : '',
      k === 0 ? (s.shop || '') : '',
      l.type,
      Number(l.qty) || 0,
      Number(l.price) || 0,
      '=F' + r + '*G' + r,
      k === 0 ? (s.payment || '') : '',
      k === 0 ? (s.notes || '') : ''
    ];
  });
}

/* ---------- plumbing ---------- */

function respond(fn) {
  let out;
  try { out = fn(); } catch (x) { out = { ok: false, error: String((x && x.message) || x) }; }
  return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
}

function auth(k) {
  const key = PropertiesService.getScriptProperties().getProperty('KEY') || '';
  if (!key) throw new Error('No KEY set. In Apps Script: Project Settings -> Script properties -> add KEY.');
  if (k !== key) throw new Error('Wrong key');
}

function tab() {
  const sh = SpreadsheetApp.getActive().getSheetByName(TAB);
  if (!sh) throw new Error('Tab not found: ' + TAB);
  return sh;
}

// last row that has a tire type (E) or a VOID (D); empty formatted rows below are ignored
function lastRow(sh) {
  const n = sh.getLastRow();
  if (n < FIRST) return FIRST - 1;
  const v = sh.getRange(FIRST, 4, n - FIRST + 1, 2).getDisplayValues();
  for (let i = v.length - 1; i >= 0; i--) if (String(v[i][1]).trim() || String(v[i][0]).trim()) return FIRST + i;
  return FIRST - 1;
}

if (typeof module !== 'undefined') module.exports = { planRows, buildRows, normNota };
