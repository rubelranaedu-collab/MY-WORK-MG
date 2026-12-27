/* Inspect the exported xlsx: unzip + report every sheet's shape. Read-only. */
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const SRC = path.join(__dirname, 'old_app.xlsx');
const OUT = path.join(__dirname, 'x');

const buf = fs.readFileSync(SRC);

/* ---- zip ---- */
let eocd = -1;
for (let i = buf.length - 22; i >= 0 && i > buf.length - 66000; i--) {
  if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
}
if (eocd < 0) throw new Error('not a zip');
const count = buf.readUInt16LE(eocd + 10);
let p = buf.readUInt32LE(eocd + 16);
const entries = {};
for (let n = 0; n < count; n++) {
  if (buf.readUInt32LE(p) !== 0x02014b50) throw new Error('bad central dir @' + p);
  const method = buf.readUInt16LE(p + 10);
  const csize = buf.readUInt32LE(p + 20);
  const nlen = buf.readUInt16LE(p + 28);
  const elen = buf.readUInt16LE(p + 30);
  const clen = buf.readUInt16LE(p + 32);
  const lho = buf.readUInt32LE(p + 42);
  const name = buf.toString('utf8', p + 46, p + 46 + nlen);
  const dataStart = lho + 30 + buf.readUInt16LE(lho + 26) + buf.readUInt16LE(lho + 28);
  const raw = buf.subarray(dataStart, dataStart + csize);
  entries[name] = method === 0 ? Buffer.from(raw) : zlib.inflateRawSync(raw);
  p += 46 + nlen + elen + clen;
}
fs.mkdirSync(OUT, { recursive: true });
for (const [name, data] of Object.entries(entries)) {
  const dest = path.join(OUT, name.replace(/[\\:]/g, '_'));
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.writeFileSync(dest, data);
}

/* ---- xml helpers ---- */
const un = (s) => s
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>')
  .replace(/&quot;/g, '"').replace(/&apos;/g, "'")
  .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
  .replace(/&amp;/g, '&');

function shared() {
  const f = path.join(OUT, 'xl/sharedStrings.xml');
  if (!fs.existsSync(f)) return [];
  const xml = fs.readFileSync(f, 'utf8');
  const out = [];
  const re = /<si>([\s\S]*?)<\/si>/g;
  let m;
  while ((m = re.exec(xml))) {
    let s = '';
    const tre = /<t[^>]*>([\s\S]*?)<\/t>/g;
    let t;
    while ((t = tre.exec(m[1]))) s += un(t[1]);
    out.push(s);
  }
  return out;
}

/* date styles: cellXfs index -> isDate */
function dateStyles() {
  const f = path.join(OUT, 'xl/styles.xml');
  if (!fs.existsSync(f)) return new Set();
  const xml = fs.readFileSync(f, 'utf8');
  const custom = {};
  const nre = /<numFmt numFmtId="(\d+)" formatCode="([^"]*)"/g;
  let m;
  while ((m = nre.exec(xml))) custom[m[1]] = m[2];
  const isDateFmt = (code) => /[ymdhsDMYHSDS]/.test(String(code).replace(/\[[^\]]*\]|"[^"]*"/g, '')) &&
    !/^(General|@|#,?#?0*)$/.test(String(code));
  const builtinDate = new Set(['14', '15', '16', '17', '22', '45', '46', '47']);
  const xf = xml.indexOf('<cellXfs');
  const xe = xml.indexOf('</cellXfs>');
  const set = new Set();
  if (xf >= 0) {
    const seg = xml.slice(xf, xe);
    const sre = /<xf\b[^>]*numFmtId="(\d+)"[^>]*>/g;
    let i = 0, s;
    while ((s = sre.exec(seg))) {
      const id = s[1];
      if (builtinDate.has(id) || (custom[id] && isDateFmt(custom[id]))) set.add(String(i));
      i++;
    }
  }
  return set;
}

function colNum(ref) {
  const m = /^([A-Z]+)/.exec(ref);
  if (!m) return -1;
  let n = 0;
  for (const ch of m[1]) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
}

function sheetGrid(file, SS, dateS) {
  const xml = fs.readFileSync(file, 'utf8');
  const rows = [];
  const rre = /<row[^>]*\br="(\d+)"[^>]*>([\s\S]*?)<\/row>/g;
  let r;
  let maxR = 0;
  while ((r = rre.exec(xml))) {
    const rIdx = Number(r[1]) - 1;
    maxR = Math.max(maxR, rIdx);
    const cells = [];
    const cre = /<c\b([^>]*)(?:\/>|>([\s\S]*?)<\/c>)/g;
    let c;
    while ((c = cre.exec(r[2]))) {
      const at = c[1];
      const body = c[2] || '';
      const refM = /\br="([A-Z]+\d+)"/.exec(at);
      const tM = /\bt="([^"]+)"/.exec(at);
      const sM = /\bs="(\d+)"/.exec(at);
      const idx = refM ? colNum(refM[1]) : cells.length;
      const t = tM ? tM[1] : '';
      let v = '';
      const vM = /<v[^>]*>([\s\S]*?)<\/v>/.exec(body);
      if (t === 's') v = SS[Number(vM[1])] || '';
      else if (t === 'inlineStr') { const im = /<t[^>]*>([\s\S]*?)<\/t>/.exec(body); v = im ? un(im[1]) : ''; }
      else if (t === 'str') v = vM ? un(vM[1]) : '';
      else if (vM) {
        v = un(vM[1]);
        if (t === 'b') v = v === '1' ? 'TRUE' : 'FALSE';
        else if (dateS.has(sM ? sM[1] : '')) v = '@DATE:' + v;
      }
      cells[idx] = String(v).trim();
    }
    rows[rIdx] = cells;
  }
  for (let i = 0; i <= maxR; i++) if (!rows[i]) rows[i] = [];
  return rows;
}

const SS = shared();
const dateS = dateStyles();
const wb = fs.readFileSync(path.join(OUT, 'xl/workbook.xml'), 'utf8');
const rels = fs.readFileSync(path.join(OUT, 'xl/_rels/workbook.xml.rels'), 'utf8');
const relMap = {};
let rm;
const rrel = /<Relationship Id="([^"]+)"[^>]*Target="([^"]+)"/g;
while ((rm = rrel.exec(rels))) relMap[rm[1]] = rm[2].replace(/^\//, '');

const sheets = [];
const sre = /<sheet[^>]*name="([^"]*)"[^>]*sheetId="([^"]*)"[^>]*r:id="([^"]+)"/g;
let sm;
while ((sm = sre.exec(wb))) {
  const target = relMap[sm[3]] || '';
  const file = path.join(OUT, 'xl', target.replace(/^xl\//, ''));
  if (!fs.existsSync(file)) { sheets.push({ name: un(sm[1]), gid: sm[2], missing: true }); continue; }
  const rows = sheetGrid(file, SS, dateS);
  const used = rows.filter((r) => r.some((c) => c !== ''));
  const header = (used[0] || []).slice(0, 14).join(' | ');
  sheets.push({
    name: un(sm[1]), gid: sm[2], rows: used.length, cols: (used[0] || []).length,
    header: header.slice(0, 160)
  });
  fs.writeFileSync(path.join(OUT, sm[2] + '.rows.json'), JSON.stringify(used));
}
console.log(JSON.stringify(sheets, null, 1));
