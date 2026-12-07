/* Tiện ích dùng chung. Mọi dữ liệu từ metadata đều được chèn bằng textContent (không innerHTML) để tránh XSS. */
(function () {
  window.FM = {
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
  const page = location.pathname.split('/').pop() || 'index.html';
  document.querySelectorAll('nav.main a').forEach(a => { if (a.getAttribute('href') === page || (page === 'model.html' && a.dataset.n === 'home')) a.classList.add('on'); });
})();
