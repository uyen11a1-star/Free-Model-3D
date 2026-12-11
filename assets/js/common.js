/* Tiện ích dùng chung. Mọi dữ liệu từ metadata đều được chèn bằng textContent (không innerHTML) để tránh XSS. */
(function () {
  const CFG = window.FM_CONFIG || {}, REPO = CFG.repo || 'uyen11a1-star/Free-Model-3D';
  function gpu() { try { const c = document.createElement('canvas'), g = c.getContext('webgl2') || c.getContext('webgl'); if (!g) return 'không có WebGL'; const e = g.getExtension('WEBGL_debug_renderer_info'); return e ? g.getParameter(e.UNMASKED_RENDERER_WEBGL) : 'WebGL (ẩn tên GPU)'; } catch { return 'không rõ'; } }
  /* ---- Đếm lượt xem/lượt tải bằng GoatCounter (miễn phí, không cookie, không cần thẻ). Gửi bằng ảnh pixel, đọc số qua JSON công khai. ---- */
  const GC = String(CFG.goatcounter || '').trim().toLowerCase();
  const ls = { get(k) { try { return localStorage.getItem(k); } catch { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch {} }, del(k) { try { localStorage.removeItem(k); } catch {} } };
  const q0 = new URLSearchParams(location.search);
  if (q0.has('owner')) { if (q0.get('owner') === '0') ls.del('fm_owner'); else ls.set('fm_owner', '1'); setTimeout(() => alert(q0.get('owner') === '0' ? 'Chế độ chủ web: TẮT. Lượt truy cập của bạn sẽ được tính.' : 'Chế độ chủ web: BẬT trên trình duyệt này. Lượt xem/tải của bạn sẽ KHÔNG được tính.'), 200); }
  const isOwner = () => ls.get('fm_owner') === '1';
  const noTrack = () => !GC || isOwner() || navigator.doNotTrack === '1' || /^(localhost|127\.\d+\.\d+\.\d+|\[::1\])$/.test(location.hostname) || location.protocol === 'file:';
  function track(path, title, event) {
    if (noTrack()) return;
    const u = 'https://' + GC + '.goatcounter.com/count?p=' + encodeURIComponent(path) + '&t=' + encodeURIComponent(title || '') + (event ? '&e=true' : '') + '&r=' + encodeURIComponent(document.referrer || '') + '&s=' + [screen.width, screen.height, devicePixelRatio || 1].join(',') + '&rnd=' + Math.random().toString(36).slice(2);
    new Image().src = u;
  }
  const num = v => { const n = parseInt(String(v == null ? '' : v).replace(/[^0-9]/g, ''), 10); return isNaN(n) ? 0 : n; };
  async function counts(paths) {
    // trả về mảng {count, unique} theo từng path, hoặc null nếu lỗi/chưa bật (thất bại thì im lặng)
    return Promise.all(paths.map(async p => {
      if (!GC) return null; const key = 'fm_c:' + p; try { const c = JSON.parse(sessionStorage.getItem(key) || 'null'); if (c && Date.now() - c.t < 300000) return c.v; } catch {}
      try {
        const r = await fetch('https://' + GC + '.goatcounter.com/counter/' + p.split('/').map(encodeURIComponent).join('/') + '.json'); if (!r.ok) return null;
        const j = await r.json(), v = { count: num(j.count), unique: num(j.count_unique) }; try { sessionStorage.setItem(key, JSON.stringify({ t: Date.now(), v })); } catch {} return v;
      } catch { return null; }
    }));
  }
  window.FM = {
    track, counts, isOwner,
    /* Mở trang tạo Issue trên GitHub đã điền sẵn thông tin chẩn đoán. Không gửi gì tự động, không cần token/backend:
       người dùng xem lại nội dung rồi tự bấm "Submit" (cần tài khoản GitHub miễn phí). */
    reportUrl(opt) {
      opt = opt || {}; const m = opt.model;
      const lines = ['**Mô tả lỗi / góp ý** (hãy viết thêm ở đây):', '', '', '---', '<details><summary>Thông tin chẩn đoán (tự động)</summary>', '',
        '- Trang: ' + location.href, m ? '- Model: ' + m.name + ' (`' + m.id + '`), ' + m.format.join('/') + ', ' + FM.fmtBytes(m.sizeBytes) + (m.triangles ? ', ' + m.triangles + ' tam giác' : '') : null,
        opt.error ? '- Lỗi: `' + String(opt.error).slice(0, 400).replace(/`/g, "'") + '`' : null,
        '- Trình duyệt: ' + navigator.userAgent, '- Màn hình: ' + screen.width + 'x' + screen.height + ' @' + (devicePixelRatio || 1) + 'x',
        '- RAM (ước tính): ' + (navigator.deviceMemory ? '≥' + navigator.deviceMemory + ' GB' : 'không rõ'), '- GPU: ' + gpu(), '', '</details>'].filter(x => x != null);
      const title = (opt.kind === 'model' && m ? '[Lỗi model] ' + m.name : '[Báo lỗi] ') + (opt.error ? ': ' + String(opt.error).slice(0, 70) : '');
      return 'https://github.com/' + REPO + '/issues/new?labels=' + encodeURIComponent(opt.kind === 'model' ? 'bug,model' : 'bug') + '&title=' + encodeURIComponent(title) + '&body=' + encodeURIComponent(lines.join('\n'));
    },
    el(tag, attrs, ...kids) {
      const e = document.createElement(tag);
      for (const [k, v] of Object.entries(attrs || {})) { if (v == null || v === false) continue; if (k === 'class') e.className = v; else if (k === 'text') e.textContent = v; else e.setAttribute(k, v === true ? '' : v); }
      for (const c of kids.flat()) if (c != null) e.append(c.nodeType ? c : document.createTextNode(c));
      return e;
    },
    fmtBytes(n) { return n < 1024 ? n + ' B' : n < 1048576 ? (n / 1024).toFixed(0) + ' KB' : (n / 1048576).toFixed(1) + ' MB'; },
    fmtNum(n) { return n == null ? '—' : n.toLocaleString('vi-VN'); },
    async loadModels() {
      const r = await fetch('data/models.json', { cache: 'no-cache' });
      if (!r.ok) throw new Error('Không tải được data/models.json (HTTP ' + r.status + ')');
      const j = await r.json(); return Array.isArray(j.models) ? j.models : [];
    },
    card(m) {
      const img = m.preview ? FM.el('img', { src: m.preview, alt: 'Xem trước ' + m.name, loading: 'lazy', decoding: 'async', width: 640, height: 480 }) : FM.el('div', { class: 'ph', text: '3D' });
      const im = FM.el('div', { class: 'im' }, img, FM.el('span', { class: 'badge', text: m.category }));
      const tx = FM.el('div', { class: 'tx' }, FM.el('h3', { text: m.name }), FM.el('p', { text: m.description }),
        FM.el('div', { class: 'meta' }, FM.el('span', { text: m.format.join('/') }), FM.el('span', { text: FM.fmtBytes(m.sizeBytes) }), m.triangles ? FM.el('span', { text: FM.fmtNum(m.triangles) + ' tam giác' }) : null));
      return FM.el('a', { class: 'card', href: 'm/' + encodeURIComponent(m.id) + '.html' }, im, tx);
    }
  };
  /* ---- Cộng đồng: gọi Supabase bằng fetch thuần (không cần thư viện). Quyền được giới hạn bằng RLS phía server. ---- */
  const SBC = CFG.supabase || {}, SBU = String(SBC.url || '').replace(/\/+$/, ''), SBK = String(SBC.key || '');
  FM.sb = {
    enabled: !!(SBU && SBK), base: SBU,
    hdr(x) { return Object.assign({ apikey: SBK }, /^eyJ/.test(SBK) ? { Authorization: 'Bearer ' + SBK } : {}, x || {}); },
    pubUrl(p) { return SBU + '/storage/v1/object/public/community/' + String(p).split('/').map(encodeURIComponent).join('/'); },
    async rest(path, opt) {
      opt = opt || {}; let r;
      try { r = await fetch(SBU + '/rest/v1/' + path, Object.assign({}, opt, { headers: FM.sb.hdr(opt.headers) })); } catch (e) { throw new Error('Không kết nối được máy chủ cộng đồng. Kiểm tra mạng rồi thử lại.'); }
      if (!r.ok) { let t = ''; try { t = await r.text(); } catch {} throw new Error('Máy chủ cộng đồng báo lỗi (HTTP ' + r.status + ')' + (t ? ': ' + t.slice(0, 200) : '')); }
      return r;
    },
    card(r) {
      const img = r.preview_path ? FM.el('img', { src: FM.sb.pubUrl(r.preview_path), alt: 'Xem trước ' + r.name, loading: 'lazy', decoding: 'async', width: 640, height: 480 }) : FM.el('div', { class: 'ph', text: '3D' });
      const im = FM.el('div', { class: 'im' }, img, FM.el('span', { class: 'badge', text: r.category }));
      const tx = FM.el('div', { class: 'tx' }, FM.el('h3', { text: r.name }), FM.el('p', { text: r.description || '' }),
        FM.el('div', { class: 'meta' }, FM.el('span', { text: 'GLB' }), r.size_bytes ? FM.el('span', { text: FM.fmtBytes(r.size_bytes) }) : null, FM.el('span', { text: 'bởi ' + (r.author || 'Ẩn danh') })));
      return FM.el('a', { class: 'card', href: 'model.html?c=' + encodeURIComponent(r.id) }, im, tx);
    }
  };
  const fc = document.querySelector('footer .cols'); if (fc) fc.append(FM.el('div', {}, FM.el('a', { href: FM.reportUrl(), target: '_blank', rel: 'noopener', text: 'Báo lỗi / góp ý' })));
  if (fc) {
    const st = FM.el('div', { class: 'ft-stat' }); fc.parentNode.append(st);
    if (isOwner()) st.textContent = 'Chế độ chủ web đang BẬT: lượt truy cập của bạn không được tính (thêm ?owner=0 vào link để tắt).';
    FM.counts(['TOTAL']).then(([t]) => { if (t && t.unique) st.textContent = '👁 ' + t.unique.toLocaleString('vi-VN') + ' khách truy cập' + (isOwner() ? ' · ' + st.textContent : ''); });
  }
  const pg = location.pathname.split('/').pop() || 'index.html';
  if (pg === 'index.html') FM.track('/', 'Trang chủ'); else if (pg === 'about.html') FM.track('/about', 'Giới thiệu'); else if (pg === 'community.html') FM.track('/community', 'Cộng đồng');
  const page = location.pathname.split('/').pop() || 'index.html';
  document.querySelectorAll('nav.main a').forEach(a => { if (a.getAttribute('href') === page || ((page === 'model.html' || /\/m\/[^/]+$/.test(location.pathname)) && a.dataset.n === 'home')) a.classList.add('on'); });
})();
