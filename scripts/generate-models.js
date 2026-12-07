#!/usr/bin/env node
/* Quét models/*, kiểm tra metadata + file, đọc thông số thật từ GLB/glTF, ghi data/models.json.
 * Chạy: node scripts/generate-models.js [--strict]   (không cần cài thêm gói nào) */
'use strict';
const fs = require('fs');
const zlib = require('zlib');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const MODELS_DIR = path.join(ROOT, 'models');
const OUT = path.join(ROOT, 'data', 'models.json');
const MAX_BYTES = 90 * 1024 * 1024;      // GitHub chặn file >100 MB; cảnh báo sớm ở 90 MB
const WARN_BYTES = 25 * 1024 * 1024;     // trên mức này sẽ báo "nặng" cho điện thoại
const MAX_PREVIEW = 600 * 1024;
const REQUIRED = ['id', 'name', 'description', 'author', 'category', 'format', 'model', 'preview', 'license'];
const FORMATS = { glb: 'GLB', gltf: 'GLTF', obj: 'OBJ', stl: 'STL', ply: 'PLY', fbx: 'FBX', zip: 'ZIP' };   // zip = nén không mất dữ liệu, bên trong 1 file model + file phụ (.mtl/.bin/texture)
const MODEL_EXT = new Set(['glb', 'gltf', 'obj', 'stl', 'ply', 'fbx']);
const COMPANION_EXT = new Set(['mtl', 'bin', 'png', 'jpg', 'jpeg', 'webp']);
const ALLOW_MISSING_PREVIEW = process.argv.includes('--allow-missing-preview');   // dùng khi CI sẽ tự tạo preview
const MAX_UNZIPPED = 300 * 1024 * 1024;     // chặn zip-bomb
const ID_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const FILE_RE = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;      // chỉ tên file trong cùng thư mục, không có / hay ..
const PREVIEW_EXT = new Set(['.jpg', '.jpeg', '.png', '.webp']);

const errors = [], warnings = [];
const err = (id, m) => errors.push(`[${id}] ${m}`);
const warn = (id, m) => warnings.push(`[${id}] ${m}`);

function safeFile(dir, name, id, field) {
  if (typeof name !== 'string' || !FILE_RE.test(name)) { err(id, `"${field}" không hợp lệ: chỉ nhận tên file trong thư mục model (không có "/", "\\" hay ".."), nhận được: ${JSON.stringify(name)}`); return null; }
  const full = path.join(dir, name);
  if (path.dirname(full) !== dir) { err(id, `"${field}" trỏ ra ngoài thư mục model`); return null; }
  let st; try { st = fs.lstatSync(full); } catch { err(id, `Không tìm thấy file "${name}" (trường "${field}")`); return null; }
  if (st.isSymbolicLink()) { err(id, `"${name}" là symlink, không cho phép`); return null; }
  if (!st.isFile()) { err(id, `"${name}" không phải file`); return null; }
  return { full, size: st.size };
}

function readZip(file) {
  // Đọc central directory (không giải nén ra đĩa). Cho phép: đúng 1 file model + các file phụ (.mtl/.bin/texture), tên phẳng.
  const b = fs.readFileSync(file); let e = -1;
  for (let i = b.length - 22; i >= Math.max(0, b.length - 65557); i--) if (b.readUInt32LE(i) === 0x06054b50) { e = i; break; }
  if (e < 0) throw new Error('không phải file ZIP hợp lệ');
  const n = b.readUInt16LE(e + 10); let p = b.readUInt32LE(e + 16); const ents = [];
  for (let k = 0; k < n; k++) {
    if (b.readUInt32LE(p) !== 0x02014b50) throw new Error('central directory bị hỏng');
    const flag = b.readUInt16LE(p + 8), method = b.readUInt16LE(p + 10), csize = b.readUInt32LE(p + 20), usize = b.readUInt32LE(p + 24), nl = b.readUInt16LE(p + 28), xl = b.readUInt16LE(p + 30), cl = b.readUInt16LE(p + 32), off = b.readUInt32LE(p + 42);
    const name = b.slice(p + 46, p + 46 + nl).toString('utf8'); if (flag & 1) throw new Error('zip có mật khẩu, không hỗ trợ');
    ents.push({ name, method, csize, usize, off }); p += 46 + nl + xl + cl;
  }
  const files = ents.filter(x => !x.name.endsWith('/'));
  for (const f of files) if (!/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(f.name)) throw new Error('tên file trong zip không hợp lệ (chỉ chữ, số, ., _, -; không thư mục con): ' + f.name);
  const extOf = f => path.extname(f.name).slice(1).toLowerCase();
  const mains = files.filter(f => MODEL_EXT.has(extOf(f)));
  if (mains.length !== 1) throw new Error('zip phải chứa đúng 1 file model (' + [...MODEL_EXT].join('/') + '), tìm thấy ' + mains.length + ': ' + files.map(x => x.name).join(', '));
  const bad = files.filter(f => f !== mains[0] && !COMPANION_EXT.has(extOf(f)));
  if (bad.length) throw new Error('zip có file không được phép: ' + bad.map(x => x.name).join(', ') + ' (cho phép file phụ: ' + [...COMPANION_EXT].join(', ') + ')');
  const total = files.reduce((a, f) => a + f.usize, 0); if (total > MAX_UNZIPPED) throw new Error('tổng dung lượng giải nén ' + (total / 1048576).toFixed(0) + ' MB vượt giới hạn ' + MAX_UNZIPPED / 1048576 + ' MB');
  const f = mains[0], nl = b.readUInt16LE(f.off + 26), xl = b.readUInt16LE(f.off + 28), data = b.slice(f.off + 30 + nl + xl, f.off + 30 + nl + xl + f.csize);
  const raw = f.method === 0 ? data : f.method === 8 ? zlib.inflateRawSync(data, { maxOutputLength: MAX_UNZIPPED + 1 }) : (() => { throw new Error('phương thức nén zip ' + f.method + ' chưa hỗ trợ (dùng deflate)'); })();
  if (raw.length !== f.usize) throw new Error('kích thước sau giải nén không khớp');
  return { name: f.name, ext: extOf(f), buf: raw, all: files.map(x => x.name), total };
}
// ---- thống kê cho các định dạng khác GLB: chỉ báo số liệu đọc được chính xác, không đoán
function bbox() { return { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity], add(x, y, z) { const m = this.min, M = this.max; if (x < m[0]) m[0] = x; if (y < m[1]) m[1] = y; if (z < m[2]) m[2] = z; if (x > M[0]) M[0] = x; if (y > M[1]) M[1] = y; if (z > M[2]) M[2] = z; }, dims() { return isFinite(this.min[0]) ? [0, 1, 2].map(i => +(this.max[i] - this.min[i]).toFixed(4)) : null; } }; }
function objInfo(buf) {
  const t = buf.toString('utf8'), bb = bbox(); let v = 0, tris = 0;
  for (const line of t.split('\n')) {
    if (line.startsWith('v ')) { const p = line.trim().split(/\s+/); bb.add(+p[1], +p[2], +p[3]); v++; }
    else if (line.startsWith('f ')) { const k = line.trim().split(/\s+/).length - 1; if (k >= 3) tris += k - 2; }
  }
  if (!v) throw new Error('OBJ không có đỉnh nào');
  return { triangles: tris, vertices: v, dimensions: bb.dims(), meshes: null, materials: null, animations: 0 };
}
function stlInfo(buf) {
  const bb = bbox();
  if (buf.length >= 84 && buf.length === 84 + 50 * buf.readUInt32LE(80)) {
    const n = buf.readUInt32LE(80);
    for (let i = 0; i < n; i++) { const o = 84 + i * 50 + 12; for (let k = 0; k < 3; k++) bb.add(buf.readFloatLE(o + k * 12), buf.readFloatLE(o + k * 12 + 4), buf.readFloatLE(o + k * 12 + 8)); }
    return { triangles: n, vertices: n * 3, dimensions: bb.dims(), meshes: 1, materials: null, animations: 0 };
  }
  const t = buf.toString('utf8'); if (!/^\s*solid/.test(t)) throw new Error('không phải STL hợp lệ');
  let n = 0; const re = /vertex\s+(\S+)\s+(\S+)\s+(\S+)/g; let m; while ((m = re.exec(t))) bb.add(+m[1], +m[2], +m[3]);
  n = (t.match(/facet\s+normal/g) || []).length; return { triangles: n, vertices: n * 3, dimensions: bb.dims(), meshes: 1, materials: null, animations: 0 };
}
const PLY_SZ = { char: 1, uchar: 1, int8: 1, uint8: 1, short: 2, ushort: 2, int16: 2, uint16: 2, int: 4, uint: 4, int32: 4, uint32: 4, float: 4, float32: 4, double: 8, float64: 8 };
function plyRead(buf, o, ty, le) { switch (ty) { case 'char': case 'int8': return buf.readInt8(o); case 'uchar': case 'uint8': return buf.readUInt8(o); case 'short': case 'int16': return le ? buf.readInt16LE(o) : buf.readInt16BE(o); case 'ushort': case 'uint16': return le ? buf.readUInt16LE(o) : buf.readUInt16BE(o); case 'int': case 'int32': return le ? buf.readInt32LE(o) : buf.readInt32BE(o); case 'uint': case 'uint32': return le ? buf.readUInt32LE(o) : buf.readUInt32BE(o); case 'float': case 'float32': return le ? buf.readFloatLE(o) : buf.readFloatBE(o); default: return le ? buf.readDoubleLE(o) : buf.readDoubleBE(o); } }
function plyInfo(buf) {
  const he = buf.indexOf('end_header'); if (he < 0 || buf.slice(0, 3).toString() !== 'ply') throw new Error('không phải PLY hợp lệ');
  const head = buf.slice(0, he).toString('utf8').split(/\r?\n/); let fmt = '', els = [];
  for (const l of head) { const p = l.trim().split(/\s+/); if (p[0] === 'format') fmt = p[1]; else if (p[0] === 'element') els.push({ name: p[1], n: +p[2], props: [] }); else if (p[0] === 'property' && els.length) els[els.length - 1].props.push(p[1] === 'list' ? { list: true, cnt: p[2], ty: p[3], name: p[4] } : { ty: p[1], name: p[2] }); }
  const vEl = els.find(e => e.name === 'vertex'), fEl = els.find(e => e.name === 'face'); if (!vEl) throw new Error('PLY không có vertex');
  const bb = bbox(); let tris = null, off = buf.indexOf('\n', he) + 1;
  if (fmt === 'ascii') {
    const lines = buf.slice(off).toString('utf8').split(/\r?\n/); const xi = vEl.props.findIndex(p => p.name === 'x');
    for (let i = 0; i < vEl.n; i++) { const p = lines[i].trim().split(/\s+/); bb.add(+p[xi], +p[xi + 1], +p[xi + 2]); }
    if (fEl) { tris = 0; for (let i = 0; i < fEl.n; i++) { const k = +lines[vEl.n + i].trim().split(/\s+/)[0]; if (k >= 3) tris += k - 2; } } else tris = 0;
  } else {
    const le = fmt === 'binary_little_endian'; if (!le && fmt !== 'binary_big_endian') throw new Error('PLY format lạ: ' + fmt);
    for (let i = 0; i < vEl.n; i++) { const vals = {}; for (const p of vEl.props) { if (p.list) throw new Error('PLY vertex có list, chưa hỗ trợ'); vals[p.name] = plyRead(buf, off, p.ty, le); off += PLY_SZ[p.ty]; } bb.add(vals.x, vals.y, vals.z); }
    tris = 0;
    if (fEl) for (let i = 0; i < fEl.n; i++) for (const p of fEl.props) { if (p.list) { const k = plyRead(buf, off, p.cnt, le); off += PLY_SZ[p.cnt] + k * PLY_SZ[p.ty]; if (p.name.startsWith('vertex_ind')) tris += Math.max(0, k - 2); } else off += PLY_SZ[p.ty]; }
  }
  return { triangles: tris, vertices: vEl.n, dimensions: bb.dims(), meshes: 1, materials: null, animations: 0 };
}
function fbxInfo(buf) {
  const head = buf.slice(0, 20).toString('latin1'); if (!head.startsWith('Kaydara FBX Binary') && !buf.slice(0, 2000).toString('latin1').includes('FBXHeaderExtension')) throw new Error('không phải FBX hợp lệ');
  return { triangles: null, vertices: null, dimensions: null, meshes: null, materials: null, animations: null, note: 'FBX: chưa đọc được thống kê' };
}
function statsFor(ext, buf) { return ext === 'glb' ? glbInfoBuf(buf) : ext === 'gltf' ? summarize(JSON.parse(buf.toString('utf8'))) : ext === 'obj' ? objInfo(buf) : ext === 'stl' ? stlInfo(buf) : ext === 'ply' ? plyInfo(buf) : fbxInfo(buf); }
function glbInfoBuf(buf) {
  if (buf.length < 20 || buf.readUInt32LE(0) !== 0x46546c67) throw new Error('không phải GLB hợp lệ (sai magic header)');
  const len = buf.readUInt32LE(8); if (len > buf.length) throw new Error('GLB bị cắt cụt');
  const jlen = buf.readUInt32LE(12); if (buf.readUInt32LE(16) !== 0x4e4f534a) throw new Error('thiếu JSON chunk');
  return summarize(JSON.parse(buf.slice(20, 20 + jlen).toString('utf8')));
}
function glbInfo(file) {
  // Đọc JSON chunk của GLB: đếm tam giác, lấy bounding box từ accessor POSITION. Không thực thi nội dung.
  const buf = fs.readFileSync(file);
  if (buf.length < 20 || buf.readUInt32LE(0) !== 0x46546c67) throw new Error('không phải GLB hợp lệ (sai magic header)');
  const len = buf.readUInt32LE(8); if (len > buf.length) throw new Error('GLB bị cắt cụt');
  const jlen = buf.readUInt32LE(12); if (buf.readUInt32LE(16) !== 0x4e4f534a) throw new Error('thiếu JSON chunk');
  return summarize(JSON.parse(buf.slice(20, 20 + jlen).toString('utf8')));
}
function summarize(g) {
  const acc = g.accessors || [];
  let tris = 0, verts = 0; const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity]; let hasBox = false;
  const meshTris = (mi) => {
    let t = 0, v = 0;
    for (const p of (g.meshes?.[mi]?.primitives) || []) {
      const mode = p.mode ?? 4; const posA = acc[p.attributes?.POSITION]; const cnt = p.indices != null ? acc[p.indices]?.count : posA?.count;
      if (posA) v += posA.count;
      if (cnt == null) continue;
      if (mode === 4) t += Math.floor(cnt / 3); else if (mode === 5 || mode === 6) t += Math.max(0, cnt - 2);
    }
    return [t, v];
  };
  // đếm theo node để model được instance nhiều lần vẫn đúng
  const visit = (ni, M) => {
    const n = g.nodes[ni]; const m = mul(M, local(n));
    if (n.mesh != null) {
      const [t, v] = meshTris(n.mesh); tris += t; verts += v;
      for (const p of g.meshes[n.mesh].primitives) { const a = acc[p.attributes?.POSITION]; if (a?.min && a?.max) { hasBox = true; for (const c of corners(a.min, a.max)) { const w = apply(m, c); for (let i = 0; i < 3; i++) { min[i] = Math.min(min[i], w[i]); max[i] = Math.max(max[i], w[i]); } } } }
    }
    for (const c of n.children || []) visit(c, m);
  };
  const I = [1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1];
  const roots = g.scenes?.[g.scene ?? 0]?.nodes || [];
  for (const r of roots) visit(r, I);
  return { triangles: tris, vertices: verts, dimensions: hasBox ? [0, 1, 2].map(i => +(max[i] - min[i]).toFixed(4)) : null, meshes: (g.meshes || []).length, materials: (g.materials || []).length, animations: (g.animations || []).length };
}
function local(n) {
  if (n.matrix) return n.matrix;
  const t = n.translation || [0, 0, 0], q = n.rotation || [0, 0, 0, 1], s = n.scale || [1, 1, 1];
  const [x, y, z, w] = q;
  return [(1 - 2 * (y * y + z * z)) * s[0], (2 * (x * y + z * w)) * s[0], (2 * (x * z - y * w)) * s[0], 0,
    (2 * (x * y - z * w)) * s[1], (1 - 2 * (x * x + z * z)) * s[1], (2 * (y * z + x * w)) * s[1], 0,
    (2 * (x * z + y * w)) * s[2], (2 * (y * z - x * w)) * s[2], (1 - 2 * (x * x + y * y)) * s[2], 0, t[0], t[1], t[2], 1];
}
function mul(a, b) { const o = new Array(16).fill(0); for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) for (let k = 0; k < 4; k++) o[i * 4 + j] += a[k * 4 + j] * b[i * 4 + k]; return o; }
function apply(m, p) { return [0, 1, 2].map(i => m[i] * p[0] + m[4 + i] * p[1] + m[8 + i] * p[2] + m[12 + i]); }
function corners(a, b) { const o = []; for (const x of [a[0], b[0]]) for (const y of [a[1], b[1]]) for (const z of [a[2], b[2]]) o.push([x, y, z]); return o; }

const entries = fs.existsSync(MODELS_DIR) ? fs.readdirSync(MODELS_DIR, { withFileTypes: true }).filter(d => d.isDirectory()).map(d => d.name).sort() : [];
const out = [], seen = new Set();
for (const dirName of entries) {
  const dir = path.join(MODELS_DIR, dirName);
  const metaPath = path.join(dir, 'metadata.json');
  if (!fs.existsSync(metaPath)) { err(dirName, 'thiếu metadata.json'); continue; }
  let meta; try { meta = JSON.parse(fs.readFileSync(metaPath, 'utf8')); } catch (e) { err(dirName, 'metadata.json không phải JSON hợp lệ: ' + e.message); continue; }
  if (!meta || typeof meta !== 'object' || Array.isArray(meta)) { err(dirName, 'metadata.json phải là một object'); continue; }
  const id = typeof meta.id === 'string' ? meta.id : dirName;
  const missing = REQUIRED.filter(k => meta[k] == null || meta[k] === '' || (Array.isArray(meta[k]) && !meta[k].length));
  if (missing.length) { err(id, `thiếu trường bắt buộc trong metadata.json: ${missing.join(', ')}`); continue; }
  let bad = false;
  if (!ID_RE.test(meta.id)) { err(id, 'id chỉ gồm chữ thường a-z, số và dấu "-"'); bad = true; }
  if (meta.id !== dirName) { err(id, `id "${meta.id}" phải trùng tên thư mục "${dirName}"`); bad = true; }
  if (seen.has(meta.id)) { err(id, 'id bị trùng'); bad = true; } seen.add(meta.id);
  for (const k of ['name', 'description', 'author', 'category', 'license']) if (typeof meta[k] !== 'string') { err(id, `"${k}" phải là chuỗi`); bad = true; }
  if (!Array.isArray(meta.format) || meta.format.some(f => typeof f !== 'string')) { err(id, '"format" phải là mảng chuỗi, ví dụ ["GLB"]'); bad = true; }
  if (bad) continue;
  const mf = safeFile(dir, meta.model, id, 'model');
  let pf = null, noPreview = false;
  if (ALLOW_MISSING_PREVIEW && typeof meta.preview === 'string' && FILE_RE.test(meta.preview) && !fs.existsSync(path.join(dir, meta.preview))) { noPreview = true; pf = { size: 0 }; warn(id, 'chưa có preview, sẽ được tạo tự động'); }
  else pf = safeFile(dir, meta.preview, id, 'preview');
  if (!mf || !pf) continue;
  const ext = path.extname(meta.model).slice(1).toLowerCase();
  if (!FORMATS[ext]) { err(id, `định dạng ".${ext}" chưa được hỗ trợ (hiện hỗ trợ: ${Object.keys(FORMATS).join(', ')})`); continue; }
  if (ext !== 'zip' && !meta.format.map(f => f.toUpperCase()).includes(FORMATS[ext])) warn(id, `"format" không liệt kê ${FORMATS[ext]} dù model là .${ext}`);
  if (!PREVIEW_EXT.has(path.extname(meta.preview).toLowerCase())) { err(id, 'preview phải là jpg/png/webp'); continue; }
  if (mf.size > MAX_BYTES) { err(id, `model ${(mf.size / 1048576).toFixed(1)} MB vượt giới hạn ${MAX_BYTES / 1048576} MB`); continue; }
  if (mf.size > WARN_BYTES) warn(id, `model ${(mf.size / 1048576).toFixed(1)} MB khá nặng cho điện thoại`);
  if (pf.size > MAX_PREVIEW) warn(id, `preview ${(pf.size / 1024).toFixed(0)} KB lớn hơn khuyến nghị ${MAX_PREVIEW / 1024} KB`);
  let info = null, inner = null, unz = null, innerExt = ext, innerAll = null;
  try {
    if (ext === 'zip') { const z = readZip(mf.full); inner = z.name; innerExt = z.ext; innerAll = z.all; unz = z.total; info = statsFor(z.ext, z.buf); }
    else { info = statsFor(ext, fs.readFileSync(mf.full)); if (ext === 'gltf') warn(id, 'glTF rời: nhớ để .bin/texture cùng thư mục và liệt kê chúng trong "files"'); }
    if (info.note) warn(id, info.note);
  } catch (e) { err(id, `không đọc được model: ${e.message}`); continue; }
  const extra = [];
  if (Array.isArray(meta.files)) for (const f of meta.files) { const s = safeFile(dir, f, id, 'files'); if (s) extra.push({ file: f, size: s.size }); }
  const base = `models/${dirName}/`;
  out.push({
    id: meta.id, name: meta.name, description: meta.description, author: meta.author, category: meta.category,
    format: meta.format, license: meta.license, featured: meta.featured === true,
    date: typeof meta.date === 'string' ? meta.date : null,
    tags: Array.isArray(meta.tags) ? meta.tags.filter(t => typeof t === 'string') : [],
    modelFile: meta.model, model: base + meta.model, archive: ext === 'zip', innerFile: inner, innerFiles: innerAll, kind: innerExt, upAxis: meta.upAxis === 'z' || meta.upAxis === 'y' ? meta.upAxis : null, uncompressedBytes: unz, preview: noPreview ? null : base + meta.preview, previewFile: meta.preview,
    files: extra.map(e => ({ path: base + e.file, size: e.size })),
    sizeBytes: mf.size + extra.reduce((a, e) => a + e.size, 0),
    triangles: info.triangles, vertices: info.vertices, dimensions: info.dimensions, meshes: info.meshes, materials: info.materials, animations: info.animations,
    source: typeof meta.source === 'string' ? meta.source : null
  });
}
out.sort((a, b) => (b.date || '').localeCompare(a.date || '') || a.name.localeCompare(b.name));
fs.mkdirSync(path.dirname(OUT), { recursive: true });
const hadErr = errors.length > 0;
fs.writeFileSync(OUT, JSON.stringify({ version: 1, count: out.length, models: out }, null, 2) + '\n');
for (const w of warnings) console.warn('⚠ ' + w);
for (const e of errors) console.error('✖ ' + e);
console.log(`${hadErr ? '⚠' : '✔'} ${out.length} model hợp lệ → data/models.json` + (hadErr ? ` (${errors.length} model bị bỏ qua do lỗi)` : ''));
if (hadErr) process.exit(1);
