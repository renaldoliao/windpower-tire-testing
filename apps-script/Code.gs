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
    // signing in is the only thing allowed without a session or the key
    if (body.action === 'signIn') return withLock(() => signIn(body.name, body.password, body.remember));
    const who = auth(body);
    if (body.action === 'read') { if (who.token) withLock(() => renew(who.token));
    return Object.assign(readRows(), { user: who.name, admin: who.admin, mustChange: !!who.mustChange }); }
    return withLock(() => {
      if (body.action === 'signOut') return signOut(body.token);
      if (body.action === 'setPassword') return setPassword(who, body.password);
      if (body.action === 'listUsers') { needAdmin(who); return listUsers(); }
      if (body.action === 'addUser') { needAdmin(who); return addUser(body.name, body.password); }
      if (body.action === 'removeUser') { needAdmin(who); return removeUser(body.name); }
      if (who.mustChange) throw new Error('Choose your own password first');
      if (body.action === 'saveSales') {
        // rows in Via's sheet are never deleted: a removed or voided sale is marked VOID where it stands
        const saved = (body.sales || []).map(s => (s.remove || s.void) ? voidSale(s, who) : saveSale(s, who));
        SpreadsheetApp.flush();
        return { ok: true, saved: saved };
      }
      throw new Error('Unknown action: ' + body.action);
    });
  });
}

/* ---------- writing one invoice ---------- */

// s = { nota:'00708', date:'01-12-26', shop:'Acun', lines:[{type:'7.50-16 WGC29', qty:10, price:1935000}],
//       payment:'due 15-12-26', notes:'trf bella 03/12' | null, void:false }
function saveSale(s, who) {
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

  stamp(sh, row, who);
  return { nota: s.nota, row: row, rows: out.length, created: !p.found };
}

// Via's own way: the rows stay, the customer cell says VOID. Nothing else is touched.
function voidSale(s, who) {
  const sh = tab(), last = lastRow(sh);
  const vals = last >= FIRST ? sh.getRange(FIRST, 1, last - FIRST + 1, 5).getDisplayValues() : [];
  const p = planRows(vals, s.was ? Object.assign({}, s, { nota: s.was }) : s, FIRST);
  if (!p.found) return { nota: s.nota, voided: false };
  // like her own VOIDs: No, Faktur, date and notes stay; customer says VOID;
  // type, qty, price, total and payment are emptied so the Total column no longer counts it
  sh.getRange(p.row, 4).setValue('VOID');
  sh.getRange(p.row, 5, p.oldLen, 5).clearContent();
  stamp(sh, p.row, who);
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

/* ---------- who is calling ---------- */
// Two ways in: a person's session (after signing in with name + password),
// or the KEY in Script properties, which only Kevin uses, to manage people.

const SESSION_DAYS = 30, SHORT_HOURS = 12, MAX_TRIES = 5, LOCK_MINUTES = 15, MIN_PASSWORD = 8, MIN_KEY = 16;
const props = () => PropertiesService.getScriptProperties();
const getJSON = k => { try { return JSON.parse(props().getProperty(k) || '{}'); } catch (x) { return {}; } };
const putJSON = (k, v) => props().setProperty(k, JSON.stringify(v));
const low = n => String(n || '').trim().toLowerCase().replace(/\s+/g, ' ');

function auth(body) {
  if (body.key) {
    const key = props().getProperty('KEY') || '';
    if (!key) throw new Error('No KEY set. In Apps Script: Project Settings -> Script properties -> add KEY.');
    if (key.length < MIN_KEY) throw new Error('The KEY is too short. Make it at least ' + MIN_KEY + ' characters in Script properties.');
    if (body.key !== key) throw new Error('Wrong key');
    return { name: 'admin', admin: true };
  }
  const ses = getJSON('SESSIONS')[body.token || ''];
  if (!ses || ses.exp < Date.now()) throw new Error('Signed out. Please sign in again.');
  const u = getJSON('USERS')[ses.u];
  if (!u) throw new Error('Signed out. Please sign in again.');
  return { name: u.name, admin: false, mustChange: !!u.mustChange, token: body.token };
}

function needAdmin(who) { if (!who.admin) throw new Error('Only Kevin can manage people'); }

function hashPw(pw, salt) {
  let h = salt + '|' + pw;
  for (let i = 0; i < 300; i++) {
    h = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, h, Utilities.Charset.UTF_8)
      .map(b => ((b + 256) % 256).toString(16).padStart(2, '0')).join('');
  }
  return h;
}

function signIn(name, pw, remember) {
  const k = low(name), cache = CacheService.getScriptCache(), fk = 'fail:' + k;
  const fails = Number(cache.get(fk) || 0);
  if (fails >= MAX_TRIES) throw new Error('Too many wrong tries. Try again in ' + LOCK_MINUTES + ' minutes.');
  const u = getJSON('USERS')[k];
  const ok = u && hashPw(String(pw || ''), u.salt) === u.hash;
  if (!u) hashPw(String(pw || ''), 'x'); // same time taken whether or not the name exists
  if (!ok) {
    cache.put(fk, String(fails + 1), LOCK_MINUTES * 60);
    throw new Error('Wrong name or password');
  }
  cache.remove(fk);
  const all = getJSON('SESSIONS'), now = Date.now(), token = Utilities.getUuid() + Utilities.getUuid();
  Object.keys(all).forEach(t => { if (all[t].exp < now) delete all[t]; });
  all[token] = remember ? { u: k, exp: now + SESSION_DAYS * 864e5, r: 1 } : { u: k, exp: now + SHORT_HOURS * 36e5 };
  putJSON('SESSIONS', all);
  return { ok: true, token: token, name: u.name, mustChange: !!u.mustChange };
}

// "keep me signed in": each time the app opens, the 30 days start again
function renew(token) {
  const all = getJSON('SESSIONS'), t = all[token], now = Date.now();
  if (!t || !t.r || t.exp - now > (SESSION_DAYS - 1) * 864e5) return;
  t.exp = now + SESSION_DAYS * 864e5;
  putJSON('SESSIONS', all);
}

function signOut(token) {
  const all = getJSON('SESSIONS');
  delete all[token || ''];
  putJSON('SESSIONS', all);
  return { ok: true };
}

function setPassword(who, pw) {
  if (who.admin) throw new Error('Sign in with your own name to change your password');
  if (String(pw || '').length < MIN_PASSWORD) throw new Error('Use at least ' + MIN_PASSWORD + ' characters');
  const users = getJSON('USERS'), k = low(who.name), salt = Utilities.getUuid();
  if (!users[k]) throw new Error('Signed out. Please sign in again.');
  users[k] = Object.assign(users[k], { salt: salt, hash: hashPw(String(pw), salt), mustChange: false });
  putJSON('USERS', users);
  return { ok: true };
}

// add a person, or give an existing person a new temporary password; they choose their own at first sign-in
function addUser(name, pw) {
  const n = String(name || '').trim(), k = low(n);
  if (!n) throw new Error('Type a name');
  if (String(pw || '').length < MIN_PASSWORD) throw new Error('Temporary password: at least ' + MIN_PASSWORD + ' characters');
  const users = getJSON('USERS'), salt = Utilities.getUuid();
  users[k] = { name: n, salt: salt, hash: hashPw(String(pw), salt), mustChange: true };
  putJSON('USERS', users);
  endSessions(k);
  return { ok: true, name: n };
}

function removeUser(name) {
  const users = getJSON('USERS'), k = low(name);
  delete users[k];
  putJSON('USERS', users);
  endSessions(k);
  return { ok: true };
}

function endSessions(k) {
  const all = getJSON('SESSIONS');
  Object.keys(all).forEach(t => { if (all[t].u === k) delete all[t]; });
  putJSON('SESSIONS', all);
}

function listUsers() {
  const users = getJSON('USERS'), ses = getJSON('SESSIONS'), now = Date.now();
  return { ok: true, users: Object.keys(users).map(k => ({
    name: users[k].name, mustChange: !!users[k].mustChange,
    devices: Object.keys(ses).filter(t => ses[t].u === k && ses[t].exp > now).length })) };
}

// a small note on the invoice number cell says who last changed it from the app; no values change
function stamp(sh, row, who) {
  if (!who) return;
  const when = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'd MMM yyyy HH:mm');
  sh.getRange(row, 2).setNote('Changed in the app by ' + who.name + ', ' + when);
}

function withLock(fn) {
  const lock = LockService.getDocumentLock();
  lock.waitLock(20000);
  try { return fn(); } finally { lock.releaseLock(); }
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
