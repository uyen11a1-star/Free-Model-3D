#!/usr/bin/env node
/* Tạo trang tĩnh cho từng model (m/<id>.html) + sitemap.xml để Google và mạng xã hội đọc được tiêu đề, mô tả, ảnh xem trước.
   Chạy SAU generate-models.js:  node scripts/generate-models.js && node scripts/build-seo.js
   Đổi tên miền bằng biến môi trường SITE_URL nếu cần. Không cần cài thêm gói nào. */
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..');
const SITE = (process.env.SITE_URL || 'https://uyen11a1-star.github.io/Free-Model-3D').replace(/\/+$/, '');
const LIC = { 'CC-BY-NC-4.0': 'https://creativecommons.org/licenses/by-nc/4.0/', 'CC0-1.0': 'https://creativecommons.org/publicdomain/zero/1.0/', 'CC-BY-4.0': 'https://creativecommons.org/licenses/by/4.0/' };
const esc = s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const clip = (s, n) => { s = String(s || '').replace(/\s+/g, ' ').trim(); return s.length <= n ? s : s.slice(0, n - 1).replace(/\s+\S*$/, '') + '…'; };
const abs = p => SITE + '/' + String(p).split('/').map(encodeURIComponent).join('/');
const data = JSON.parse(fs.readFileSync(path.join(root, 'data/models.json'), 'utf8'));
const models = data.models || [];
const tpl = fs.readFileSync(path.join(root, 'model.html'), 'utf8');
const dir = path.join(root, 'm');
fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true });
function pngJpgSize(file) { try { const b = fs.readFileSync(file); if (b[0] === 0xff) { let i = 2; while (i < b.length) { if (b[i] !== 0xff) { i++; continue; } const m = b[i + 1]; if (m >= 0xc0 && m <= 0xc3) return [b.readUInt16BE(i + 7), b.readUInt16BE(i + 5)]; i += 2 + b.readUInt16BE(i + 2); } } } catch {} return [640, 480]; }
let n = 0;
for (const m of models) {
  const url = SITE + '/m/' + encodeURIComponent(m.id) + '.html';
  const title = m.name + ' – Mô hình 3D miễn phí (' + (m.format || ['GLB']).join('/') + ') | Free Model 3D';
  const desc = clip(m.description, 158);
  const img = m.preview ? abs(m.preview) : SITE + '/assets/images/og.jpg';
  const [iw, ih] = m.preview ? pngJpgSize(path.join(root, m.preview)) : [1200, 630];
  const ld = { '@context': 'https://schema.org', '@type': '3DModel', name: m.name, description: clip(m.description, 500), url, image: img, encodingFormat: m.kind === 'glb' ? 'model/gltf-binary' : undefined, contentUrl: abs(m.model), license: LIC[m.license], isAccessibleForFree: true, datePublished: m.date || undefined, keywords: (m.tags || []).join(', ') || undefined, genre: m.category, author: { '@type': 'Organization', name: m.author || 'Free Model 3D' }, isPartOf: { '@type': 'WebSite', name: 'Free Model 3D', url: SITE + '/' } };
  const head = [
    '<base href="../">', '<meta name="description" content="' + esc(desc) + '">', '<link rel="canonical" href="' + esc(url) + '">',
    '<meta property="og:type" content="website"><meta property="og:site_name" content="Free Model 3D"><meta property="og:locale" content="vi_VN">',
    '<meta property="og:title" content="' + esc(m.name + ' – mô hình 3D miễn phí') + '"><meta property="og:description" content="' + esc(desc) + '"><meta property="og:url" content="' + esc(url) + '">',
    '<meta property="og:image" content="' + esc(img) + '"><meta property="og:image:width" content="' + iw + '"><meta property="og:image:height" content="' + ih + '"><meta property="og:image:alt" content="' + esc('Ảnh xem trước ' + m.name) + '">',
    '<meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="' + esc(m.name + ' – mô hình 3D miễn phí') + '"><meta name="twitter:description" content="' + esc(desc) + '"><meta name="twitter:image" content="' + esc(img) + '">',
    '<script type="application/ld+json">' + JSON.stringify(ld).replace(/</g, '\\u003c') + '</script>',
    '<script>window.FM_ID=' + JSON.stringify(m.id).replace(/</g, '\\u003c') + '</script>'].join('\n');
  const fallback = '<article class="notice" style="text-align:left"><h1>' + esc(m.name) + '</h1><p>' + esc(m.description) + '</p>' + (m.preview ? '<p><img src="' + esc(m.preview) + '" alt="' + esc('Ảnh xem trước ' + m.name) + '" width="640" height="480" style="max-width:100%;height:auto;border-radius:12px"></p>' : '') + '<p>Danh mục: ' + esc(m.category) + ' · Định dạng: ' + esc((m.format || []).join(', ')) + ' · Giấy phép: ' + esc(m.license) + '</p><p><a href="' + esc(m.model) + '" download>Tải xuống ' + esc(m.modelFile) + '</a> · <a href="index.html">Về thư viện</a></p><p>Đang tải trình xem 3D… (cần bật JavaScript)</p></article>';
  let html = tpl.replace(/<meta charset="utf-8">/, m0 => m0 + '\n' + head).replace(/<title>[^<]*<\/title>/, '<title>' + esc(title) + '</title>').replace('<main class="wrap" id="app"><div class="notice">Đang tải…</div></main>', '<main class="wrap" id="app">' + fallback + '</main>');
  if (!html.includes('window.FM_ID') || !html.includes('<base href')) throw new Error('Không chèn được thẻ SEO vào model.html (mẫu đã đổi?)');
  fs.writeFileSync(path.join(dir, m.id + '.html'), html); n++;
}
const today = new Date().toISOString().slice(0, 10);
const urls = [[SITE + '/', today, '1.0'], [SITE + '/community.html', today, '0.6'], [SITE + '/about.html', today, '0.3'], ...models.map(m => [SITE + '/m/' + encodeURIComponent(m.id) + '.html', m.date || today, '0.8'])];
fs.writeFileSync(path.join(root, 'sitemap.xml'), '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' + urls.map(([u, d, p]) => '  <url><loc>' + esc(u) + '</loc><lastmod>' + d + '</lastmod><priority>' + p + '</priority></url>').join('\n') + '\n</urlset>\n');
console.log('Đã tạo ' + n + ' trang model trong m/ và sitemap.xml (' + urls.length + ' địa chỉ) cho ' + SITE);
