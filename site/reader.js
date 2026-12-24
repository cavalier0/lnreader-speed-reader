/* The Reader: one word at a time (RSVP), or a few lines at a time.
   Everything runs on the device. No network requests are made from here
   except one same-origin fetch of lnreader.js for the "Copy" button. */
(() => {
'use strict';

const $ = (s) => document.querySelector(s);
const LS = {
  get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* full or blocked: carry on */ } },
};

/* ---------- Settings ---------- */
const DEFAULTS = { wpm: 300, chunk: 1, size: 1, pause: 1, hue: 'red', lines: 3, linesAuto: 1, mode: 'word' };
const S = Object.assign({}, DEFAULTS, LS.get('nwr.set', {}));
const saveSettings = () => LS.set('nwr.set', S);
const WPM_MIN = 100, WPM_MAX = 1000, WPM_STEP = 25;

/* ---------- Text into words ---------- */
// Pasted text is either one paragraph per line, or hard-wrapped with blank
// lines between paragraphs (Project Gutenberg style). Tell them apart.
function paragraphs(text) {
  text = text.replace(/\r\n?/g, '\n').replace(/\u00ad/g, '');
  const lines = text.split('\n');
  const full = lines.filter((l) => l.trim());
  const wrapped = /\n[ \t]*\n/.test(text) && full.length > 8 &&
    full.filter((l) => l.length >= 45 && l.length <= 95).length / full.length > 0.6;
  const parts = wrapped ? text.split(/\n[ \t]*\n+/).map((p) => p.replace(/\n/g, ' ')) : lines;
  return parts.map((p) => p.trim()).filter(Boolean);
}
// "word—word" is two things to read; so is a very long hyphenated word.
function pieces(t) {
  let out = t.split(/(?<=[—–]|--)(?=[^\s—–-])/);
  if (t.length > 14) out = out.flatMap((x) => x.split(/(?<=[A-Za-z]-)(?=[A-Za-z])/));
  return out;
}
const SENT_END = /[.!?…。！？]["'”’)\]»]*$/;
const SOFT_END = /[,;:—–]["'”’)\]»]*$|--$/;

let W = [], paraEnd = [], sentStart = [], chapters = [], cum = new Float64Array(1), N = 0;
let doc = null, docId = '';

function buildDoc(d) {
  W = []; paraEnd = []; sentStart = []; chapters = [];
  for (const part of d.parts) {
    const at = W.length;
    for (const p of paragraphs(part.text)) {
      let start = 1, any = false;
      for (const raw of p.split(/\s+/)) for (const t of pieces(raw)) {
        if (!t) continue;
        W.push(t); paraEnd.push(0); sentStart.push(start); any = true;
        start = SENT_END.test(t) ? 1 : 0;
      }
      if (any) paraEnd[W.length - 1] = 1;
    }
    if (W.length > at) chapters.push({ title: part.title || '', i: at });
  }
  N = W.length;
  weigh();
}
// How long each word is held, in units of one plain word. cum[] is the
// running total, so "time left" is exact and not a guess.
function weigh() {
  const P = [0, 1, 1.7][S.pause] ?? 1;
  cum = new Float64Array(N + 1);
  for (let i = 0; i < N; i++) {
    const t = W[i];
    let x = 1;
    if (t.length > 8) x += Math.min(0.6, (t.length - 8) * 0.1);
    if (SENT_END.test(t)) x += 1.1 * P; else if (SOFT_END.test(t)) x += 0.5 * P;
    if (paraEnd[i]) x += 0.9 * P;
    cum[i + 1] = cum[i] + x;
  }
}
function hash(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(36) + s.length.toString(36); }

/* ---------- Saved text (IndexedDB) and place (localStorage) ---------- */
const store = {
  db() { return new Promise((ok, no) => { const r = indexedDB.open('nw-reader', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); }); },
  async get(k) { try { const db = await this.db(); return await new Promise((ok, no) => { const q = db.transaction('kv').objectStore('kv').get(k); q.onsuccess = () => ok(q.result); q.onerror = () => no(q.error); }); } catch { return undefined; } },
  async set(k, v) { try { const db = await this.db(); await new Promise((ok, no) => { const tx = db.transaction('kv', 'readwrite'); tx.objectStore('kv').put(v, k); tx.oncomplete = ok; tx.onerror = () => no(tx.error); }); } catch { /* private mode: the text just is not kept */ } },
};
function savePos() {
  if (!docId) return;
  const all = LS.get('nwr.pos', {});
  all[docId] = [i, Date.now()];
  const keys = Object.keys(all);
  if (keys.length > 30) keys.sort((a, b) => all[a][1] - all[b][1]).slice(0, keys.length - 30).forEach((k) => delete all[k]);
  LS.set('nwr.pos', all);
}
const loadPos = (id) => { const p = LS.get('nwr.pos', {})[id]; return p ? p[0] : 0; };

/* ---------- EPUB, read with the browser's own unzip ---------- */
async function inflate(bytes) {
  if (typeof DecompressionStream === 'undefined') throw new Error('This browser cannot open EPUB files. Paste the text instead.');
  const s = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(s).arrayBuffer());
}
function zipEntries(buf) {
  const v = new DataView(buf), u = new Uint8Array(buf);
  let e = buf.byteLength - 22;
  while (e >= 0 && v.getUint32(e, true) !== 0x06054b50) e--;
  if (e < 0) throw new Error('That file is not a valid EPUB.');
  const count = v.getUint16(e + 10, true); let p = v.getUint32(e + 16, true);
  const dec = new TextDecoder(), out = new Map();
  for (let k = 0; k < count && v.getUint32(p, true) === 0x02014b50; k++) {
    const method = v.getUint16(p + 10, true), csize = v.getUint32(p + 20, true);
    const nl = v.getUint16(p + 28, true), xl = v.getUint16(p + 30, true), cl = v.getUint16(p + 32, true), off = v.getUint32(p + 42, true);
    const name = dec.decode(u.subarray(p + 46, p + 46 + nl));
    out.set(name, async () => {
      const ds = off + 30 + v.getUint16(off + 26, true) + v.getUint16(off + 28, true);
      const data = u.subarray(ds, ds + csize);
      if (method === 0) return data;
      if (method === 8) return inflate(data);
      throw new Error('This EPUB uses a kind of compression the reader cannot open.');
    });
    p += 46 + nl + xl + cl;
  }
  return out;
}
const BLOCK = /^(p|div|h[1-6]|li|blockquote|section|article|tr|dt|dd|pre|figcaption|hr|br)$/i;
function textOf(node, out) {
  for (const c of node.childNodes) {
    if (c.nodeType === 3) out.push(c.nodeValue.replace(/\s+/g, ' '));
    else if (c.nodeType === 1) {
      const n = c.localName;
      if (/^(script|style|head|nav|rt|rp|svg|img)$/i.test(n)) continue;
      const b = BLOCK.test(n);
      if (b) out.push('\n');
      textOf(c, out);
      if (b) out.push('\n');
    }
  }
}
async function readEpub(buf, fallbackName) {
  const zip = zipEntries(buf), dec = new TextDecoder();
  const file = async (name) => { const f = zip.get(name); if (!f) throw new Error('That EPUB is missing a part (' + name + ').'); return dec.decode(await f()); };
  const xml = (s, type) => new DOMParser().parseFromString(s, type);
  if (zip.has('META-INF/encryption.xml') && /EncryptedData/.test(await file('META-INF/encryption.xml')))
    throw new Error('This EPUB is copy-protected, so it cannot be opened here.');
  const container = xml(await file('META-INF/container.xml'), 'application/xml');
  const opfPath = container.getElementsByTagName('rootfile')[0]?.getAttribute('full-path');
  if (!opfPath) throw new Error('That file is not a valid EPUB.');
  const opf = xml(await file(opfPath), 'application/xml');
  const base = opfPath.includes('/') ? opfPath.slice(0, opfPath.lastIndexOf('/') + 1) : '';
  const items = new Map();
  for (const it of opf.getElementsByTagName('item')) items.set(it.getAttribute('id'), it.getAttribute('href'));
  const title = opf.getElementsByTagNameNS('*', 'title')[0]?.textContent.trim() || fallbackName;
  const parts = [];
  for (const ref of opf.getElementsByTagName('itemref')) {
    const href = items.get(ref.getAttribute('idref')); if (!href) continue;
    let path = new URL(href.split('#')[0], 'http://x/' + base.split('/').map(encodeURIComponent).join('/')).pathname.slice(1);
    try { path = decodeURIComponent(path); } catch { /* keep as written */ }
    if (!zip.has(path)) continue;
    const src = await file(path);
    let d = xml(src, 'application/xhtml+xml');
    if (d.getElementsByTagName('parsererror').length) d = xml(src, 'text/html');
    const body = d.getElementsByTagName('body')[0]; if (!body) continue;
    const out = []; textOf(body, out);
    const text = out.join('').replace(/[ \t]*\n[ \t\n]*/g, '\n').trim();
    if (!/\S/.test(text)) continue;
    const head = body.querySelector('h1,h2,h3')?.textContent.replace(/\s+/g, ' ').trim();
    parts.push({ title: (head || 'Part ' + (parts.length + 1)).slice(0, 80), text });
  }
  if (!parts.length) throw new Error('No readable text was found in that EPUB.');
  return { title, parts };
}

/* ---------- Loading page ---------- */
const msg = (t, bad) => { const m = $('#msg'); m.textContent = t || ''; m.classList.toggle('bad', !!bad); };
const SAMPLE = `This is a short sample, so you can feel how it works before you bring your own text.

Each word lands in the same place. One letter is coloured: keep your eyes on it and let the words come to you. There is nothing to chase across the page, which is where most of the time in normal reading goes.

Notice the small pauses. A comma gets a beat, a full stop gets a longer one, and a new paragraph gets the longest of all. Without them the words run together, and the meaning goes with them.

If it feels slow, swipe up. If you lose the thread, swipe right to hear the sentence again. "Was that too fast?" you might ask. Then swipe down; nobody is keeping score.

When you are ready, go back, paste a chapter, and carry on from there.`;

async function openFile(f) {
  if (!f) return;
  msg('Opening ' + f.name + '…');
  try {
    const name = f.name.replace(/\.[^.]+$/, '');
    const d = /\.epub$/i.test(f.name) || f.type === 'application/epub+zip'
      ? await readEpub(await f.arrayBuffer(), name)
      : { title: name, parts: [{ title: '', text: await f.text() }] };
    await begin(d);
  } catch (err) { msg(err.message || 'That file could not be opened.', true); }
}
async function begin(d, keep = true) {
  buildDoc(d);
  if (!N) { msg('There are no words in that text.', true); return; }
  doc = d; docId = hash(d.parts.map((p) => p.text).join('\n'));
  if (keep) store.set('doc', d);
  msg('');
  enterReader(Math.min(loadPos(docId), N - 1));
}
async function showResume() {
  const d = await store.get('doc');
  if (!d || !d.parts) return;
  const id = hash(d.parts.map((p) => p.text).join('\n'));
  const words = d.parts.reduce((n, p) => n + (p.text.match(/\S+/g) || []).length, 0);
  const at = loadPos(id);
  $('#resume-title').textContent = d.title || d.parts[0].text.slice(0, 60);
  $('#resume-meta').textContent = Math.min(100, Math.round(at / Math.max(1, words) * 100)) + '% read · ' + words.toLocaleString('en-GB') + ' words';
  $('#resume').hidden = false;
  $('#resume-go').onclick = () => begin(d, false);
}

$('#start').onclick = () => {
  const t = $('#text').value;
  if (!t.trim()) { msg('Paste some text first, or try the sample.', true); return; }
  begin({ title: t.trim().split('\n')[0].slice(0, 60), parts: [{ title: '', text: t }] });
};
$('#sample').onclick = () => begin({ title: 'Sample', parts: [{ title: '', text: SAMPLE }] }, false);
$('#file').onchange = (e) => { openFile(e.target.files[0]); e.target.value = ''; };
const drop = $('#drop');
addEventListener('dragover', (e) => { e.preventDefault(); drop.classList.add('over'); });
addEventListener('dragleave', (e) => { if (!e.relatedTarget) drop.classList.remove('over'); });
addEventListener('drop', (e) => { e.preventDefault(); drop.classList.remove('over'); if ($('#read').hidden) openFile(e.dataTransfer.files[0]); });

/* ---------- The reader ---------- */
const el = {
  read: $('#read'), stage: $('#stage'), wordbox: $('#wordbox'), word: $('#word'), wl: $('#wl'), wp: $('#wp'), wr: $('#wr'),
  context: $('#context'), linebox: $('#linebox'), lines: $('#lines'), hint: $('#hint'), seek: $('#seek'),
  left: $('#left'), pct: $('#pct'), wpm: $('#wpm'), chapter: $('#chapter'),
};
let i = 0, playing = false, timer = 0, due = 0, ramp = 0, wake = null;
let blk = { a: 0, b: 0 }, spans = [], curSpan = null;
const tapMode = () => S.mode === 'lines' && !S.linesAuto;

function enterReader(at) {
  i = at;
  $('#load').hidden = true; document.querySelector('.top').hidden = true; el.read.hidden = false;
  $('#title').textContent = doc.title || '';
  el.seek.max = Math.max(0, N - 1);
  el.chapter.hidden = chapters.length < 2;
  el.chapter.replaceChildren(...chapters.map((c, k) => new Option(c.title || 'Part ' + (k + 1), k)));
  applySettings();
  history.pushState({ reading: 1 }, '');
  el.stage.focus({ preventScroll: true });
}
function leaveReader() {
  pause(); savePos();
  el.read.hidden = true; $('#load').hidden = false; document.querySelector('.top').hidden = false;
  showResume();
}
addEventListener('popstate', () => { if (!el.read.hidden) leaveReader(); });
$('#close').onclick = () => history.back();

/* One word (or a short group) with its focus letter. */
function chunkLen(at) {
  const max = S.mode === 'word' ? S.chunk : 1;
  let n = 1, chars = W[at].length;
  while (n < max && at + n < N && !paraEnd[at + n - 1] && !SENT_END.test(W[at + n - 1]) && !SOFT_END.test(W[at + n - 1]) && chars + 1 + W[at + n].length <= 24) { chars += 1 + W[at + n].length; n++; }
  return n;
}
// The letter the eye should rest on: a little left of the middle.
function pivot(word) {
  const lead = word.match(/^[^\p{L}\p{N}]*/u)[0].length;
  const core = word.slice(lead).replace(/[^\p{L}\p{N}]+$/u, '').length;
  const o = core <= 1 ? 0 : core <= 5 ? 1 : core <= 9 ? 2 : core <= 13 ? 3 : 4;
  return Math.min(word.length - 1, lead + o);
}
function showWord() {
  const n = chunkLen(i), ws = W.slice(i, i + n), str = ws.join(' ');
  const m = Math.floor((n - 1) / 2);
  const at = ws.slice(0, m).reduce((a, x) => a + x.length + 1, 0) + pivot(ws[m]);
  el.wl.textContent = str.slice(0, at); el.wp.textContent = str[at]; el.wr.textContent = str.slice(at + 1);
  const width = el.wordbox.clientWidth, x = Math.round(width * (n > 1 ? 0.44 : 0.36));
  const base = Math.min(width * 0.115, 68) * [0.8, 1, 1.25, 1.5][S.size];
  let fs = base;
  for (let pass = 0; pass < 2; pass++) {
    el.word.style.fontSize = fs + 'px';
    const l = el.wl.getBoundingClientRect().width, p = el.wp.getBoundingClientRect().width, r = el.wr.getBoundingClientRect().width;
    const k = Math.min(1, (x - 8) / (l + p / 2), (width - x - 8) / (r + p / 2));
    if (pass === 0 && k < 1) { fs = Math.max(12, fs * k); continue; }
    el.word.style.transform = `translateX(${x - l - p / 2}px)`;
    break;
  }
  el.wordbox.style.setProperty('--x', x + 'px');
  el.wordbox.style.setProperty('--wh', Math.round(base * 1.3) + 'px');
  if (!playing) showContext(n);
}
function showContext(n) {
  let a = i, b = i + n;
  while (a > 0 && !sentStart[a] && i - a < 40) a--;
  while (b < N && !sentStart[b] && b - i < 40) b++;
  el.context.replaceChildren(W.slice(a, i).join(' ') + (a < i ? ' ' : ''), Object.assign(document.createElement('b'), { textContent: W.slice(i, i + n).join(' ') }), ' ' + W.slice(i + n, b).join(' '));
}

/* A few lines: a slice of the text is laid out, and a window N lines tall
   slides over it. Only ~1,000 words are in the page at once. */
function renderBlock() {
  let a = Math.max(0, i - 150); while (a > 0 && !paraEnd[a - 1] && i - a < 500) a--;
  let b = Math.min(N, i + 700); while (b < N && !paraEnd[b - 1] && b - i < 1000) b++;
  const esc = (s) => s.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
  let h = a > 0 && !paraEnd[a - 1] ? '<p class="cont">' : '<p>';
  for (let k = a; k < b; k++) { h += `<span>${esc(W[k])}</span> `; if (paraEnd[k] && k < b - 1) h += '</p><p>'; }
  el.lines.style.transition = 'none';
  el.lines.innerHTML = h + '</p>';
  blk = { a, b }; spans = Array.from(el.lines.getElementsByTagName('span')); curSpan = null;
  if (S.linesAuto) for (let k = 0; k < i - a; k++) spans[k].className = 'done';
}
const lineH = () => parseFloat(getComputedStyle(el.lines).lineHeight);
function showLines(fresh) {
  const near = (i - blk.a < 120 && blk.a > 0) || (blk.b - i < 160 && blk.b < N);
  if (fresh || i < blk.a || i >= blk.b || near || !spans.length) renderBlock();
  const s = spans[i - blk.a], lh = lineH();
  let y = s.offsetTop;
  if (S.linesAuto) {
    if (curSpan && curSpan !== s) curSpan.className = 'done';
    s.className = 'cur'; curSpan = s;
    y -= Math.floor((S.lines - 1) / 2) * lh;
  }
  el.lines.style.transform = `translateY(${-y}px)`;
  if (el.lines.style.transition) { void el.lines.offsetHeight; el.lines.style.transition = ''; }
}
// Tap mode: move by one window of lines.
function page(dir) {
  showLines();
  const lh = lineH(), top = spans[i - blk.a].offsetTop, want = top + dir * S.lines * lh;
  let k = i - blk.a;
  if (dir > 0) { while (k < spans.length && spans[k].offsetTop < want - 1) k++; if (k >= spans.length) { if (blk.b >= N) return finish(); k = spans.length - 1; } }
  else { while (k > 0 && spans[k - 1].offsetTop >= want - 1) k--; }
  i = blk.a + k; show(); savePos();
}

function show(fresh) {
  if (S.mode === 'word') showWord(); else showLines(fresh);
  const p = N > 1 ? i / (N - 1) : 1;
  el.seek.value = i; el.seek.style.setProperty('--p', (p * 100).toFixed(2) + '%');
  el.pct.textContent = Math.round(p * 100) + '%';
  const mins = (cum[N] - cum[i]) / S.wpm;
  el.left.textContent = mins < 1 ? 'Under a minute left' : mins < 90 ? Math.round(mins) + ' min left' : Math.floor(mins / 60) + ' h ' + Math.round(mins % 60) + ' min left';
  if (chapters.length > 1) { let c = 0; while (c + 1 < chapters.length && chapters[c + 1].i <= i) c++; el.chapter.value = c; }
}

/* Playing. */
function step() {
  if (!playing) return;
  show();
  const n = chunkLen(i);
  const slow = 1 + 0.6 * Math.max(0, (4 - ramp++) / 4);        // ease in over the first few words
  due += (cum[i + n] - cum[i]) * 60000 / S.wpm * slow;
  timer = setTimeout(() => {
    if (i + n >= N) return finish();
    i += n;
    if ((i & 31) === 0) savePos();
    step();
  }, Math.max(0, due - performance.now()));
}
function play() {
  if (playing || tapMode()) return;
  if (i >= N - 1 && N > 1) i = 0;
  playing = true; ramp = 0; due = performance.now();
  setState(); step();
  navigator.wakeLock?.request('screen').then((w) => { wake = w; if (!playing) w.release(); }).catch(() => {});
}
function pause() {
  if (!playing) return;
  playing = false; clearTimeout(timer);
  wake?.release().catch(() => {}); wake = null;
  setState(); show(); savePos();
}
function finish() { pause(); el.hint.textContent = 'The end'; savePos(); }
function setState() {
  el.read.classList.toggle('playing', playing); el.read.classList.toggle('paused', !playing);
  const tap = tapMode();
  $('#i-play').toggleAttribute('hidden', playing || tap); $('#i-pause').toggleAttribute('hidden', !playing || tap); $('#i-next').toggleAttribute('hidden', !tap);
  $('#play').setAttribute('aria-label', tap ? 'Next lines' : playing ? 'Pause' : 'Play');
  $('#back').setAttribute('aria-label', tap ? 'Previous lines' : 'Back a sentence');
  $('#fwd').setAttribute('aria-label', tap ? 'Next lines' : 'Forward a sentence');
  el.hint.textContent = tap ? 'Tap for the next lines' : i > 0 ? 'Tap to carry on' : 'Tap to start';
}
const main = () => (tapMode() ? page(1) : playing ? pause() : play());
function jump(to) {
  i = Math.max(0, Math.min(N - 1, to));
  if (playing) { clearTimeout(timer); ramp = 0; due = performance.now(); step(); } else show();
  savePos();
}
function sentence(dir) {
  if (tapMode()) return page(dir);
  let k = i;
  if (dir < 0) { while (k > 0 && !sentStart[k]) k--; if (i - k < 3) { k--; while (k > 0 && !sentStart[k]) k--; } }
  else { k++; while (k < N - 1 && !sentStart[k]) k++; }
  jump(k);
}
function speed(d) {
  S.wpm = Math.max(WPM_MIN, Math.min(WPM_MAX, Math.round((S.wpm + d) / WPM_STEP) * WPM_STEP));
  saveSettings(); el.wpm.textContent = S.wpm; markSettings();
  if (!playing) show();
}

/* Settings. */
function markSettings() {
  for (const g of document.querySelectorAll('.seg[data-set]')) for (const b of g.children) b.setAttribute('aria-pressed', String(S[g.dataset.set]) === b.dataset.v);
  $('#m-word').setAttribute('aria-pressed', S.mode === 'word'); $('#m-lines').setAttribute('aria-pressed', S.mode === 'lines');
}
function applySettings() {
  document.documentElement.dataset.hue = S.hue;
  el.wpm.textContent = S.wpm;
  el.wordbox.hidden = S.mode !== 'word'; el.linebox.hidden = S.mode !== 'lines';
  el.read.classList.toggle('auto', S.mode === 'lines' && !!S.linesAuto);
  const fs = [1.05, 1.2, 1.4, 1.65][S.size];
  el.linebox.style.setProperty('--n', S.lines); el.linebox.style.setProperty('--fs', fs + 'rem'); el.linebox.style.setProperty('--lh', (fs * 1.65).toFixed(3) + 'rem');
  if (tapMode()) pause();
  markSettings(); setState(); show(true);
}
document.querySelectorAll('.seg[data-set]').forEach((g) => g.addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b) return;
  const k = g.dataset.set;
  S[k] = typeof DEFAULTS[k] === 'number' ? Number(b.dataset.v) : b.dataset.v;
  saveSettings();
  if (k === 'pause') weigh();
  applySettings();
}));
const setMode = (m) => { S.mode = m; saveSettings(); const was = playing; pause(); applySettings(); if (was && !tapMode()) play(); };
$('#m-word').onclick = () => setMode('word'); $('#m-lines').onclick = () => setMode('lines');
const sheet = $('#sheet');
const openSheet = (on) => { if (on) pause(); sheet.hidden = !on; $('#gear').setAttribute('aria-expanded', on); (on ? $('#sheet-x') : $('#gear')).focus(); };
$('#gear').onclick = () => openSheet(true); $('#sheet-x').onclick = () => openSheet(false);
sheet.addEventListener('click', (e) => { if (e.target === sheet) openSheet(false); });

/* Buttons, touch and keys. */
$('#play').onclick = main; $('#back').onclick = () => sentence(-1); $('#fwd').onclick = () => sentence(1);
$('#slower').onclick = () => speed(-WPM_STEP); $('#faster').onclick = () => speed(WPM_STEP);
el.seek.addEventListener('input', () => jump(Number(el.seek.value)));
el.chapter.addEventListener('change', () => jump(chapters[Number(el.chapter.value)].i));

let down = null;
el.stage.addEventListener('pointerdown', (e) => { down = { x: e.clientX, y: e.clientY, t: performance.now() }; });
el.stage.addEventListener('pointercancel', () => { down = null; });
el.stage.addEventListener('pointerup', (e) => {
  if (!down) return;
  const dx = e.clientX - down.x, dy = e.clientY - down.y, ax = Math.abs(dx), ay = Math.abs(dy); down = null;
  if (ax < 12 && ay < 12) return main();
  if (ay > 36 && ay > ax * 1.3) return speed(dy < 0 ? WPM_STEP : -WPM_STEP);
  if (ax > 36 && ax > ay * 1.3) return sentence(dx > 0 ? -1 : 1);
});
addEventListener('keydown', (e) => {
  if (el.read.hidden || e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.key === 'Escape') { if (!sheet.hidden) openSheet(false); else if (playing) pause(); else history.back(); return; }
  const tag = e.target.tagName;
  if (!sheet.hidden || tag === 'SELECT' || tag === 'INPUT' || (tag === 'BUTTON' && e.key === ' ')) return;
  const act = { ' ': main, ArrowLeft: () => sentence(-1), ArrowRight: () => sentence(1), ArrowUp: () => speed(WPM_STEP), ArrowDown: () => speed(-WPM_STEP) }[e.key];
  if (act) { e.preventDefault(); act(); }
});
let rz = 0;
addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(() => { if (!el.read.hidden) show(true); }, 120); });
document.addEventListener('visibilitychange', () => { if (document.hidden) { pause(); savePos(); } });
addEventListener('pagehide', savePos);

/* ---------- LNReader script: copy button ---------- */
const lnCode = { full: '', loader: '' };
fetch('lnreader.js', { cache: 'no-store' }).then((r) => (r.ok ? r.text() : '')).then((t) => { lnCode.full = t; }).catch(() => {});
fetch('installer.js', { cache: 'no-store' }).then((r) => (r.ok ? r.text() : '')).then((t) => { lnCode.loader = t; }).catch(() => {});
document.querySelectorAll('[data-src]').forEach((b) => {
  b.onclick = async () => {
    const m = $('#ln-msg'), code = lnCode[b.dataset.src], v = /VERSION = (\d+)/.exec(lnCode.full);
    try {
      if (!code) throw 0;
      await navigator.clipboard.writeText(code);
      m.textContent = (b.dataset.src === 'full' ? 'Copied the full script' + (v ? ', version ' + v[1] : '') : 'Copied the installer') + '. Now paste it into LNReader.';
      m.classList.remove('bad');
    } catch { m.textContent = 'Copying did not work here. Use "Download it" instead.'; m.classList.add('bad'); }
  };
});

showResume();
})();
