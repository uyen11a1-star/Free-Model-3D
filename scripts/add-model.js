#!/usr/bin/env node
/* Thêm model mới bằng 1 lệnh: tạo models/<id>/, copy (hoặc nén ZIP) file, ghi metadata.json, rồi kiểm tra bằng generate-models.js.
 *
 *   node scripts/add-model.js duong/dan/file.glb --name "Ancient Tree" --desc "Mô tả" --category Nature [--author "Tên"] [--license CC-BY-NC-4.0]
 *        [--id ancient-tree] [--tags tree,oak] [--featured] [--zip | --no-zip] [--preview anh.jpg] [--up z] [--extra file.mtl,tex.png]
 *
 * Định dạng: glb, gltf, obj, stl, ply, fbx (hoặc .zip dựng sẵn). Tự nén ZIP khi file > 8 MB (ép bằng --zip / --no-zip).
 * Không bịa dữ liệu: thiếu --name / --desc / --category thì dừng và báo. Preview: truyền --preview, hoặc để trống để GitHub Actions tự chụp khi deploy. */
'use strict';
const fs = require('fs'), path = require('path'), zlib = require('zlib'), cp = require('child_process');
const ROOT = path.resolve(__dirname, '..');
const args = process.argv.slice(2); const opt = {}; const pos = [];
for (let i = 0; i < args.length; i++) { const a = args[i]; if (a.startsWith('--')) { const k = a.slice(2); if (['featured', 'zip', 'no-zip'].includes(k)) opt[k] = true; else opt[k] = args[++i]; } else pos.push(a); }
const die = m => { console.error('✖ ' + m); process.exit(1); };
const src = pos[0]; if (!src) die('Thiếu đường dẫn file model. Ví dụ: node scripts/add-model.js model.glb --name "Tên" --desc "Mô tả" --category Nature');
if (!fs.existsSync(src) || !fs.statSync(src).isFile()) die('Không tìm thấy file: ' + src);
const missing = ['name', 'desc', 'category'].filter(k => !opt[k]); if (missing.length) die('Thiếu tham số bắt buộc: ' + missing.map(k => '--' + k).join(', ') + ' (script không tự bịa thông tin)');
const ext = path.extname(src).slice(1).toLowerCase(); const OK = ['glb', 'gltf', 'obj', 'stl', 'ply', 'fbx', 'zip']; if (!OK.includes(ext)) die('Định dạng .' + ext + ' chưa hỗ trợ. Hỗ trợ: ' + OK.join(', '));
const slug = s => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
const id = opt.id ? slug(opt.id) : slug(opt.name); if (!id) die('Không tạo được id từ tên; hãy truyền --id');
const dir = path.join(ROOT, 'models', id); if (fs.existsSync(dir)) die('models/' + id + ' đã tồn tại. Xóa hoặc đổi --id.');
// ---- ZIP writer tối giản (deflate)
const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc32 = b => { let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
function makeZip(files) {   // files: [{name, data}]
  const parts = [], cen = []; let off = 0; const d = new Date(), dt = ((d.getFullYear() - 1980) << 9 | (d.getMonth() + 1) << 5 | d.getDate()), tm = (d.getHours() << 11 | d.getMinutes() << 5 | d.getSeconds() >> 1);
  for (const f of files) {
    const nb = Buffer.from(f.name), raw = f.data, def = zlib.deflateRawSync(raw, { level: 9 }), use = def.length < raw.length, body = use ? def : raw, crc = crc32(raw);
    const lh = Buffer.alloc(30); lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt16LE(0x0800, 6); lh.writeUInt16LE(use ? 8 : 0, 8); lh.writeUInt16LE(tm, 10); lh.writeUInt16LE(dt, 12); lh.writeUInt32LE(crc, 14); lh.writeUInt32LE(body.length, 18); lh.writeUInt32LE(raw.length, 22); lh.writeUInt16LE(nb.length, 26);
    parts.push(lh, nb, body);
    const ch = Buffer.alloc(46); ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(20, 4); ch.writeUInt16LE(20, 6); ch.writeUInt16LE(0x0800, 8); ch.writeUInt16LE(use ? 8 : 0, 10); ch.writeUInt16LE(tm, 12); ch.writeUInt16LE(dt, 14); ch.writeUInt32LE(crc, 16); ch.writeUInt32LE(body.length, 20); ch.writeUInt32LE(raw.length, 24); ch.writeUInt16LE(nb.length, 28); ch.writeUInt32LE(off, 42);
    cen.push(ch, nb); off += 30 + nb.length + body.length;
  }
  const cdSize = cen.reduce((a, b) => a + b.length, 0), end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10); end.writeUInt32LE(cdSize, 12); end.writeUInt32LE(off, 16);
  return Buffer.concat([...parts, ...cen, end]);
}
const safeName = n => /^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(n);
const extras = (opt.extra ? opt.extra.split(',') : []).map(f => f.trim()).filter(Boolean);
const srcDir = path.dirname(path.resolve(src)); const extraFiles = extras.map(f => { const p = path.resolve(srcDir, f); if (!fs.existsSync(p)) die('Không thấy file phụ: ' + f); if (!safeName(path.basename(p))) die('Tên file phụ không hợp lệ: ' + f); return { name: path.basename(p), data: fs.readFileSync(p) }; });
if (!safeName(path.basename(src))) die('Tên file chỉ được gồm chữ, số, ., _, - (đổi tên file rồi chạy lại): ' + path.basename(src));
const size = fs.statSync(src).size; const wantZip = ext !== 'zip' && !opt['no-zip'] && (opt.zip || size > 8 * 1048576 || extraFiles.length > 0);
fs.mkdirSync(dir, { recursive: true });
let modelName;
if (ext === 'zip') { modelName = 'model.zip'; fs.copyFileSync(src, path.join(dir, modelName)); }
else if (wantZip) { modelName = 'model.zip'; fs.writeFileSync(path.join(dir, modelName), makeZip([{ name: path.basename(src), data: fs.readFileSync(src) }, ...extraFiles])); }
else { modelName = 'model.' + ext; fs.copyFileSync(src, path.join(dir, modelName)); for (const f of extraFiles) fs.writeFileSync(path.join(dir, f.name), f.data); }
let prev = 'preview.jpg';
if (opt.preview) { const pe = path.extname(opt.preview).toLowerCase(); if (!['.jpg', '.jpeg', '.png', '.webp'].includes(pe)) die('--preview phải là jpg/png/webp'); prev = 'preview' + (pe === '.jpeg' ? '.jpg' : pe); fs.copyFileSync(opt.preview, path.join(dir, prev)); }
const fmt = ext === 'zip' ? [] : [ext.toUpperCase()];
const meta = { id, name: opt.name, description: opt.desc, author: opt.author || 'Free Model 3D', category: opt.category, format: fmt.length ? fmt : ['GLB'], model: modelName, preview: prev, license: opt.license || 'CC-BY-NC-4.0', featured: !!opt.featured, date: new Date().toISOString().slice(0, 10) };
if (opt.tags) meta.tags = opt.tags.split(',').map(t => t.trim()).filter(Boolean);
if (opt.up) meta.upAxis = opt.up.toLowerCase();
if (!wantZip && extraFiles.length) meta.files = extraFiles.map(f => f.name);
fs.writeFileSync(path.join(dir, 'metadata.json'), JSON.stringify(meta, null, 2) + '\n');
console.log('✔ Đã tạo models/' + id + '/ (' + modelName + (wantZip ? ', nén ZIP ' + (fs.statSync(path.join(dir, modelName)).size / 1048576).toFixed(1) + ' MB' : '') + ')' + (opt.preview ? '' : ' – chưa có preview: GitHub Actions sẽ tự chụp khi deploy'));
const r = cp.spawnSync(process.execPath, [path.join(__dirname, 'generate-models.js'), ...(opt.preview ? [] : ['--allow-missing-preview'])], { stdio: 'inherit', cwd: ROOT });
if (r.status !== 0) { console.error('⚠ Kiểm tra báo lỗi ở trên. Sửa models/' + id + '/metadata.json hoặc xóa thư mục rồi chạy lại.'); process.exit(r.status || 1); }
console.log('Tiếp theo:  git add -A && git commit -m "Add ' + id + '" && git push');
