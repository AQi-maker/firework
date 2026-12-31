(() => {
  'use strict';
  const byId = id => document.getElementById(id);
  const scrim = byId('scrim'), scene = byId('scene'), words = byId('words');
  const dedication = byId('dedication'), fallback = byId('fallback'), url = byId('url');
  const kinds = ['gold','heart','saturn','peony'];
  const segmenter = window.Intl && Intl.Segmenter ? new Intl.Segmenter('zh', {granularity:'grapheme'}) : null;
  function chars(s) {
    const clean = s.replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g,'').slice(0,180);
    return (segmenter ? Array.from(segmenter.segment(clean), v => v.segment) : Array.from(clean)).slice(0,24);
  }
  function encode(s) {
    const data = new TextEncoder().encode(s);
    return btoa(String.fromCharCode(...data)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
  }
  function decode(fragment) {
    try {
      if (!fragment || fragment.length > 1024) return '';
      const data = atob(fragment.replace(/-/g,'+').replace(/_/g,'/'));
      return chars(new TextDecoder('utf-8',{fatal:true}).decode(Uint8Array.from(data, c => c.charCodeAt(0)))).join('').trim();
    } catch { return ''; }
  }
  let timer;
  function notify(text) {
    const status = byId('status');
    status.textContent = text;
    status.classList.add('show');
    clearTimeout(timer);
    timer = setTimeout(() => status.classList.remove('show'),2200);
  }
  document.addEventListener('fire:notice', event => notify(event.detail));
  function display(s) {
    dedication.firstElementChild.textContent = s;
    dedication.hidden = !s;
    document.title = s ? s + ' · 送你一场烟花' : '送你一场烟花';
  }
  function count() {
    const a = chars(words.value);
    if (words.value !== a.join('')) words.value = a.join('');
    byId('length').textContent = a.length + ' / 24';
    fallback.hidden = true;
  }
  function fromLocation() {
    const params = new URLSearchParams(location.hash.slice(1));
    words.value = decode(params.get('w'));
    display(words.value);
    count();
    const index = Number(params.get('f'));
    if (kinds[index]) window.fireShow.select(kinds[index], false);
  }
  fromLocation();
  addEventListener('hashchange', fromLocation);

  function link() {
    const base = /^https?:$/.test(location.protocol) && !/^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname)
      ? location.origin + location.pathname : 'https://aqi-maker.github.io/firework/';
    const hash = new URLSearchParams();
    if (words.value.trim()) hash.set('w',encode(words.value.trim()));
    const choice = kinds.indexOf(window.fireShow.kind);
    if (choice > 0) hash.set('f', choice);
    return base + (hash.toString() ? '#' + hash.toString() : '');
  }
  function open() {
    scrim.hidden = false;
    scene.setAttribute('inert','');
    count();
    window.fireShow.hold(true);
    words.focus();
  }
  function close() {
    words.blur();
    scrim.hidden = true;
    scene.removeAttribute('inert');
    window.fireShow.hold(false);
    byId('write').focus({preventScroll:true});
  }
  function preview() {
    close();
    display(words.value.trim());
    // Keep the preview on this device, even when the share link targets GitHub Pages.
    const here = new URL(location.href);
    here.hash = new URL(link()).hash;
    try { history.replaceState(null,'',here.href); } catch {}
    window.fireShow.celebrate();
  }
  function manualCopy(value) {
    url.value = value;
    fallback.hidden = false;
    url.focus();
    url.select();
    url.setSelectionRange(0,value.length);
    try { return document.execCommand('copy'); } catch { return false; }
  }
  byId('write').onclick = open;
  byId('close').onclick = close;
  scrim.onclick = e => { if (e.target === scrim) close(); };
  scrim.onkeydown = event => {
    if (event.key === 'Escape') close();
    if (event.key === 'Tab') {
      const first = byId('close'), last = fallback.hidden ? byId('copy') : url;
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    }
    if (event.key === 'Enter' && event.target === words && !event.isComposing) preview();
  };
  words.oninput = e => { if (!e.isComposing) count(); };
  words.oncompositionend = count;
  for (const b of document.querySelectorAll('.presets button')) {
    b.onclick = () => { words.value = b.textContent; count(); };
  }
  byId('preview').onclick = preview;
  byId('copy').onclick = async () => {
    count();
    const value = link();
    let ok = false;
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(value);
        ok = true;
      }
    } catch {}
    if (!ok) ok = manualCopy(value);
    if (ok) { preview(); notify('链接已复制，粘贴到微信即可'); }
  };
  url.onclick = () => url.select();
})();
