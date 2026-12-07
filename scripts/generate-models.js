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
const FORMATS = { glb: 'GLB', gltf: 'GLTF', zip: 'ZIP' };   // zip = nén không mất dữ liệu, bên trong là đúng 1 file .glb. OBJ: mở rộng sau (xem README)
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

function readZipGlb(file) {
  // Đọc central directory, yêu cầu đúng 1 entry .glb (tên phẳng, không thư mục). Không giải nén ra đĩa.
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
  if (files.length !== 1 || !/^[A-Za-z0-9][A-Za-z0-9._-]*\.glb$/i.test(files[0].name)) throw new Error('zip phải chứa đúng 1 file .glb ở thư mục gốc (tên chỉ gồm chữ, số, ., _, -), tìm thấy: ' + files.map(x => x.name).join(', '));
  const f = files[0]; if (f.usize > MAX_UNZIPPED) throw new Error('file giải nén ' + (f.usize / 1048576).toFixed(0) + ' MB vượt giới hạn ' + MAX_UNZIPPED / 1048576 + ' MB');
  const nl = b.readUInt16LE(f.off + 26), xl = b.readUInt16LE(f.off + 28), data = b.slice(f.off + 30 + nl + xl, f.off + 30 + nl + xl + f.csize);
  const raw = f.method === 0 ? data : f.method === 8 ? zlib.inflateRawSync(data, { maxOutputLength: MAX_UNZIPPED + 1 }) : (() => { throw new Error('phương thức nén zip ' + f.method + ' chưa hỗ trợ (dùng deflate)'); })();
  if (raw.length !== f.usize) throw new Error('kích thước sau giải nén không khớp');
  return { name: f.name, buf: raw };
}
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
  const mf = safeFile(dir, meta.model, id, 'model'); const pf = safeFile(dir, meta.preview, id, 'preview');
  if (!mf || !pf) continue;
  const ext = path.extname(meta.model).slice(1).toLowerCase();
  if (!FORMATS[ext]) { err(id, `định dạng ".${ext}" chưa được hỗ trợ (hiện hỗ trợ: ${Object.keys(FORMATS).join(', ')})`); continue; }
  if (ext !== 'zip' && !meta.format.map(f => f.toUpperCase()).includes(FORMATS[ext])) warn(id, `"format" không liệt kê ${FORMATS[ext]} dù model là .${ext}`);
  if (!PREVIEW_EXT.has(path.extname(meta.preview).toLowerCase())) { err(id, 'preview phải là jpg/png/webp'); continue; }
  if (mf.size > MAX_BYTES) { err(id, `model ${(mf.size / 1048576).toFixed(1)} MB vượt giới hạn ${MAX_BYTES / 1048576} MB`); continue; }
  if (mf.size > WARN_BYTES) warn(id, `model ${(mf.size / 1048576).toFixed(1)} MB khá nặng cho điện thoại`);
  if (pf.size > MAX_PREVIEW) warn(id, `preview ${(pf.size / 1024).toFixed(0)} KB lớn hơn khuyến nghị ${MAX_PREVIEW / 1024} KB`);
  let info = null, inner = null, unz = null;
  try {
    if (ext === 'zip') { const z = readZipGlb(mf.full); inner = z.name; unz = z.buf.length; info = glbInfoBuf(z.buf); }
    else if (ext === 'glb') info = glbInfo(mf.full);
    else { info = summarize(JSON.parse(fs.readFileSync(mf.full, 'utf8'))); warn(id, 'glTF rời: nhớ để .bin/texture cùng thư mục và liệt kê chúng trong "files"'); }
  } catch (e) { err(id, `không đọc được model: ${e.message}`); continue; }
  const extra = [];
  if (Array.isArray(meta.files)) for (const f of meta.files) { const s = safeFile(dir, f, id, 'files'); if (s) extra.push({ file: f, size: s.size }); }
  const base = `models/${dirName}/`;
  out.push({
    id: meta.id, name: meta.name, description: meta.description, author: meta.author, category: meta.category,
    format: meta.format, license: meta.license, featured: meta.featured === true,
    date: typeof meta.date === 'string' ? meta.date : null,
    tags: Array.isArray(meta.tags) ? meta.tags.filter(t => typeof t === 'string') : [],
    modelFile: meta.model, model: base + meta.model, archive: ext === 'zip', innerFile: inner, uncompressedBytes: unz, preview: base + meta.preview,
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
