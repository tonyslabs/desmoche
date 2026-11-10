(function () {
  'use strict';
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };

  /* Revelado al hacer scroll */
  var rv = $$('.rv');
  var reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (!('IntersectionObserver' in window) || reduce) {
    rv.forEach(function (e) { e.classList.add('in'); });
  } else {
    var io = new IntersectionObserver(function (es) {
      es.forEach(function (e) {
        if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); }
      });
    }, { rootMargin: '0px 0px -8% 0px', threshold: 0.08 });
    rv.forEach(function (e, i) { e.style.transitionDelay = (i % 3) * 70 + 'ms'; io.observe(e); });
  }

  /* Detección del sistema */
  function detectOS() {
    var uad = navigator.userAgentData;
    var p = ((uad && uad.platform) || '').toLowerCase();
    var ua = (navigator.userAgent || '').toLowerCase();
    if (/android/.test(p) || /android/.test(ua)) return 'android';
    if (/iphone|ipad|ipod/.test(ua) || p === 'ios') return 'apple';
    if (/windows/.test(p) || /windows/.test(ua)) return 'windows';
    if (/mac/.test(p) || /macintosh|mac os/.test(ua)) return (navigator.maxTouchPoints > 1 ? 'apple' : 'apple');
    if (/linux|cros/.test(p) || /linux|x11/.test(ua)) return 'linux';
    return '';
  }
  var os = detectOS();
  if (os === 'apple') {
    var note = $('#ios-note'); if (note) note.hidden = false;
  } else if (os) {
    var card = $('.dl[data-os="' + os + '"]');
    if (card) {
      card.classList.add('is-reco');
      var b = $('.badge', card); if (b) b.hidden = false;
    }
  }

  /* latest.json: versión, fecha, tamaños y sha256 */
  function fmtSize(n) {
    if (!(n > 0)) return '';
    var mb = n / 1048576;
    if (mb < 1) return Math.max(1, Math.round(n / 1024)) + ' KB';
    return mb.toLocaleString('es', { maximumFractionDigits: 1, minimumFractionDigits: mb < 100 ? 1 : 0 }) + ' MB';
  }
  function fmtDate(s) {
    var d = new Date(s + 'T12:00:00');
    if (isNaN(d)) return '';
    return d.toLocaleDateString('es', { day: 'numeric', month: 'long', year: 'numeric' });
  }
  fetch('/downloads/latest.json', { cache: 'no-cache' })
    .then(function (r) { if (!r.ok) throw 0; return r.json(); })
    .then(function (j) {
      if (!j || typeof j !== 'object') return;
      if (j.version) {
        var ver = $('[data-ver]');
        $('[data-v]', ver).textContent = j.version;
        var f = j.date ? fmtDate(j.date) : '';
        $('[data-d]', ver).textContent = f ? ' · ' + f : '';
        ver.hidden = false;
      }
      var files = j.files || {};
      $$('.file').forEach(function (li) {
        var m = files[li.getAttribute('data-file')];
        if (!m) return;
        var s = fmtSize(m.size), sz = $('.size', li);
        if (s) { sz.textContent = s; sz.hidden = false; }
        if (m.sha256 && /^[0-9a-f]{16,}$/i.test(m.sha256)) {
          var h = $('.hash', li), c = $('code', h);
          c.textContent = m.sha256.slice(0, 12) + '…' + m.sha256.slice(-8);
          c.title = m.sha256;
          h.setAttribute('data-sha', m.sha256);
          h.hidden = false;
        }
      });
    })
    .catch(function () { /* sin JSON la página se ve igual, solo sin tamaños */ });

  /* Copiar sha256 */
  function copyText(t) {
    if (navigator.clipboard && window.isSecureContext) return navigator.clipboard.writeText(t);
    return new Promise(function (ok, no) {
      var a = document.createElement('textarea');
      a.value = t; a.setAttribute('readonly', ''); a.style.cssText = 'position:fixed;opacity:0';
      document.body.appendChild(a); a.select();
      try { document.execCommand('copy') ? ok() : no(); } catch (e) { no(); }
      document.body.removeChild(a);
    });
  }
  document.addEventListener('click', function (e) {
    var btn = e.target.closest && e.target.closest('.copy');
    if (!btn) return;
    var h = btn.closest('.hash'), sha = h && h.getAttribute('data-sha');
    if (!sha) return;
    copyText(sha).then(function () { btn.textContent = '¡Copiado!'; }, function () { btn.textContent = 'Error'; });
    clearTimeout(btn._t);
    btn._t = setTimeout(function () { btn.textContent = 'Copiar'; }, 1800);
  });
})();
