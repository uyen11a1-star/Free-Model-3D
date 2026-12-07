/* Tiện ích dùng chung. Mọi dữ liệu từ metadata đều được chèn bằng textContent (không innerHTML) để tránh XSS. */
(function () {
  const REPO = 'uyen11a1-star/Free-Model-3D';   // đổi nếu bạn đổi tên repo/tài khoản
  function gpu() { try { const c = document.createElement('canvas'), g = c.getContext('webgl2') || c.getContext('webgl'); if (!g) return 'không có WebGL'; const e = g.getExtension('WEBGL_debug_renderer_info'); return e ? g.getParameter(e.UNMASKED_RENDERER_WEBGL) : 'WebGL (ẩn tên GPU)'; } catch { return 'không rõ'; } }
  window.FM = {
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
      const img = FM.el('img', { src: m.preview, alt: 'Xem trước ' + m.name, loading: 'lazy', decoding: 'async', width: 640, height: 480 });
      const im = FM.el('div', { class: 'im' }, img, FM.el('span', { class: 'badge', text: m.category }));
      const tx = FM.el('div', { class: 'tx' }, FM.el('h3', { text: m.name }), FM.el('p', { text: m.description }),
        FM.el('div', { class: 'meta' }, FM.el('span', { text: m.format.join('/') }), FM.el('span', { text: FM.fmtBytes(m.sizeBytes) }), m.triangles ? FM.el('span', { text: FM.fmtNum(m.triangles) + ' tam giác' }) : null));
      return FM.el('a', { class: 'card', href: 'model.html?id=' + encodeURIComponent(m.id) }, im, tx);
    }
  };
  const fc = document.querySelector('footer .cols'); if (fc) fc.append(FM.el('div', {}, FM.el('a', { href: FM.reportUrl(), target: '_blank', rel: 'noopener', text: 'Báo lỗi / góp ý' })));
  const page = location.pathname.split('/').pop() || 'index.html';
  document.querySelectorAll('nav.main a').forEach(a => { if (a.getAttribute('href') === page || (page === 'model.html' && a.dataset.n === 'home')) a.classList.add('on'); });
})();
