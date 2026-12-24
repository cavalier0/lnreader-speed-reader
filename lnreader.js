/* Speed reader for LNReader (Android), from lab.numinousworks.com/reader
   Paste all of this into: More > Settings > Custom Code > Code Snippets > + JavaScript.

   Round button, bottom right of a chapter (a word with one red letter): start from the paragraph on screen.
   Tap: pause / play.     Swipe up / down: faster / slower.
   Swipe right: back a sentence.     Swipe left: skip a sentence.
   The ≡ button: switch to a few lines at a time. The same button then switches back to one word.
   The gear, top right: settings.
   X: close, and the chapter scrolls to where you stopped.

   Settings are changed with the gear. The values below are only the starting ones.
   An unofficial add-on for LNReader. Problems or ideas: github.com/cavalier0/lnreader-speed-reader/issues */
if (!window.__nwRsvp) {
  window.__nwRsvp = true;
  (function () {
    var VERSION = 11;
    var S = {
      wpm: 300,      // speed, words a minute
      words: 1,      // word view: words shown at a time, 1, 2 or 3
      pause: 1,      // pause at punctuation: 0 off, 1 short, 1.7 long
      size: 1,       // text size: 0 small, 1 medium, 2 large, 3 extra large
      hue: 'red',    // focus colour: 'red', 'amber' or 'teal'
      view: 'word',  // view to open in: 'word' or 'lines'
      lines: 3,      // lines view: lines shown at a time, 2 to 5
      auto: 1,       // lines view: 1 moves by itself, 0 moves when you tap
      match: 0,      // 1 uses LNReader's own colours and font, 0 uses ours
      smart: 0,      // 1 slows for dense passages and speeds up for quick dialogue
      skip: 1,       // 1 leaves out translator notes, links and repeated titles
      hint: 1        // 1 shows the short how-to the first time
    };
    var BUTTON_UP = 96;  // how far the start button sits above the bottom edge, in px

    var STEP = 25, MIN = 100, MAX = 1000, LH = 33;
    var HUES = { red: '#FF5A4D', amber: '#FFB85C', teal: '#7AD6D0' }, SIZES = [0.85, 1, 1.2, 1.4];
    var SENT = /[.!?…。！？]["'”’)\]»]*$/, SOFT = /[,;:—–]["'”’)\]»]*$|--$/;
    var W = [], blockOf = [], sentStart = [], paraEnd = [], cum = [0], blocks = [], spans = [], marked = 0;
    var i = 0, playing = false, timer = 0, due = 0, ramp = 0, open = false, waitingNext = false, chapId = null, sent = -1, last = null, slowTo = -1;
    var stats = { d: '', w: 0, ms: 0, h: {} }, canStore = false, viaInstaller = !!window.__nwRsvpL;
    // The installer, as offered on the page (lnreader-loader.js), so settings can be handed back as one whole snippet.
    var INSTALLER = "if(!window.__nwRsvpL){window.__nwRsvpL=1;(function(){var u='https://lab.numinousworks.com/reader/lnreader.js',k='nwRsvpCode',run=function(t){(0,eval)(t)};fetch(u,{cache:'no-cache'}).then(function(r){if(!r.ok)throw 0;return r.text()}).then(function(t){try{localStorage.setItem(k,t)}catch(e){}run(t)}).catch(function(){try{var t=localStorage.getItem(k);if(t)run(t)}catch(e){}})})()}";

    // Settings: the values above, then any set in the snippet (window.nwRsvpSet = { wpm: 350 }),
    // then whatever was changed with the gear. The app does not allow storage for every source
    // (downloaded chapters have no site address), so failing to store is expected and harmless.
    function take(from) { if (from) for (var k in S) if (typeof from[k] === typeof S[k]) S[k] = from[k]; }
    take(window.nwRsvpSet);
    if (window.nwRsvpSet && window.nwRsvpSet.hint === undefined) S.hint = 0;   // settings kept from before the how-to existed: not a newcomer
    try {
      localStorage.setItem('nwRsvpTest', '1'); canStore = localStorage.getItem('nwRsvpTest') === '1';
      take(JSON.parse(localStorage.getItem('nwRsvpSet') || 'null'));
      var st = JSON.parse(localStorage.getItem('nwRsvpStats') || 'null'); if (st) { if (st.d === today()) stats = st; else stats.h = st.h || {}; if (!stats.h) stats.h = {}; }
    } catch (e) {}
    S.wpm = Math.max(MIN, Math.min(MAX, S.wpm)); S.lines = Math.max(2, Math.min(5, S.lines)); if (!HUES[S.hue]) S.hue = 'red'; if (!SIZES[S.size]) S.size = 1;
    function today() { var d = new Date(); return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate(); }
    function keep() { try { localStorage.setItem('nwRsvpSet', JSON.stringify(S)); localStorage.setItem('nwRsvpStats', JSON.stringify(stats)); } catch (e) {} }
    function tapLines() { return S.view === 'lines' && !S.auto; }

    var css = document.createElement('style');
    css.textContent =
      '#nw-rsvp-go{position:fixed;right:14px;bottom:' + BUTTON_UP + 'px;z-index:2147483000;width:46px;height:46px;border-radius:50%;border:1px solid currentColor;' +
      'background:var(--readerSettings-theme,#111);color:var(--readerSettings-textColor,#ddd);opacity:.6;padding:0}' +
      '#nw-rsvp{position:fixed;inset:0;z-index:2147483001;display:none;flex-direction:column;background:#0B0B0C;color:#EDEBE6;font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;' +
      'text-align:left;text-indent:0;letter-spacing:normal;word-spacing:normal;touch-action:none;user-select:none;-webkit-user-select:none;padding-top:var(--StatusBar-currentHeight,0px)}' +
      '#nw-rsvp.match{background:var(--readerSettings-theme,#0B0B0C);color:var(--readerSettings-textColor,#EDEBE6);font-family:var(--readerSettings-fontFamily,inherit)}' +
      '#nw-rsvp.on{display:flex}' +
      '#nw-rsvp .bar{height:3px;background:rgba(128,128,128,.3)}#nw-rsvp .bar i{display:block;height:3px;width:0;background:var(--f)}' +
      '#nw-rsvp .meta{display:flex;justify-content:space-between;align-items:center;padding:2px 4px 2px 14px;font:13px/1.4 sans-serif}#nw-rsvp .meta span{opacity:.6}#nw-rsvp .meta .pct{margin-left:auto;margin-right:4px}' +
      '#nw-rsvp .mid{flex:1;display:flex;flex-direction:column;justify-content:center;overflow:hidden}' +
      '#nw-rsvp .box{position:relative;padding:22px 0;text-align:left;direction:ltr}' +
      '#nw-rsvp .box:before,#nw-rsvp .box:after{content:"";position:absolute;left:var(--x,36%);width:2px;height:13px;margin-left:-1px;background:var(--f);opacity:.55}' +
      '#nw-rsvp .box:before{top:0}#nw-rsvp .box:after{bottom:0}' +
      '#nw-rsvp .w{display:inline-block;white-space:pre;font-weight:500;line-height:1.3}#nw-rsvp .w b{font-weight:inherit;color:var(--f)}' +
      '#nw-rsvp .ctx{min-height:6.4em;margin:26px 20px 0;text-align:center;font-size:15px;line-height:1.6;opacity:.55}#nw-rsvp .ctx b{font-weight:inherit;opacity:1;color:var(--f)}' +
      '#nw-rsvp .lb{display:none;overflow:hidden;margin:0 20px;height:calc(var(--n)*var(--lh))}' +
      '#nw-rsvp .ln{position:relative;font-size:var(--ls);line-height:var(--lh);text-align:left;transition:transform .22s ease}' +
      '#nw-rsvp .ln p{margin:0;padding:0;text-indent:1.4em}' +
      '#nw-rsvp.auto .ln span{opacity:.45}#nw-rsvp.auto .ln span.done{opacity:.7}#nw-rsvp.auto .ln span.cur{opacity:1;box-shadow:0 2px 0 var(--f)}' +
      '#nw-rsvp.lines .box,#nw-rsvp.lines .ctx{display:none}#nw-rsvp.lines .lb{display:block}' +
      '#nw-rsvp .keys{display:flex;justify-content:space-around;align-items:center;padding:8px 4px 22px}' +
      '#nw-rsvp button{width:44px;height:44px;border-radius:50%;border:1px solid rgba(128,128,128,.5);background:transparent;color:inherit;font:400 20px/1 sans-serif;padding:0}' +
      '#nw-rsvp .meta button{border:0;opacity:.7}' +
      '#nw-rsvp .spd{min-width:56px;text-align:center;font:600 17px/1.2 sans-serif}#nw-rsvp .spd small{display:block;font-weight:400;font-size:11px;opacity:.6}' +
      '#nw-rsvp .next{display:none;width:auto;height:48px;border-radius:24px;padding:0 20px;margin:18px auto 0;font-size:16px}' +
      '#nw-rsvp.playing .keys,#nw-rsvp.playing .meta{opacity:.3}#nw-rsvp.playing .ctx{visibility:hidden}' +
      '#nw-rsvp .set{display:none;position:absolute;inset:0;z-index:2;overflow-y:auto;touch-action:pan-y;background:inherit;padding:0 18px 28px;font:15px/1.4 sans-serif}' +
      '#nw-rsvp .set .sh{position:sticky;top:0;z-index:1;display:flex;align-items:center;justify-content:space-between;margin:0 -18px;padding:calc(var(--StatusBar-currentHeight,0px) + 10px) 18px 10px;background:inherit;border-bottom:1px solid rgba(128,128,128,.25)}' +
      '#nw-rsvp.setting .set{display:block}' +
      '#nw-rsvp .set h2{margin:0;font:600 18px/1.3 sans-serif}#nw-rsvp .set h3{margin:16px 0 6px;font:400 13px/1.3 sans-serif;opacity:.65}' +
      '#nw-rsvp .set .seg{display:flex;gap:6px}#nw-rsvp .set .seg button{flex:1;width:auto;height:42px;border-radius:10px;font-size:15px}' +
      '#nw-rsvp .set .seg button.on{background:var(--f);border-color:var(--f);color:#16100f;font-weight:600}' +
      '#nw-rsvp .set .tog{display:flex;align-items:center;gap:12px;width:100%;height:auto;min-height:46px;margin-top:10px;padding:8px 0;border:0;border-radius:0;text-align:left;font-size:15px;line-height:1.35}' +
      '#nw-rsvp .set .tog i{flex:none;width:24px;height:24px;border:1px solid rgba(128,128,128,.7);border-radius:6px;font:700 16px/22px sans-serif;text-align:center}' +
      '#nw-rsvp .set .tog.on i{background:var(--f);border-color:var(--f);color:#16100f}#nw-rsvp .set .tog.on i:before{content:"\\2713"}' +
      '#nw-rsvp .set .tog small{display:block;font-size:12.5px;opacity:.6}' +
      '#nw-rsvp .tip{display:none;position:absolute;inset:0;z-index:3;align-items:center;justify-content:center;background:#0B0B0C;color:#EDEBE6;font:16px/1.5 sans-serif}#nw-rsvp.tipping .tip{display:flex}' +
      '#nw-rsvp .tip div{max-width:300px;padding:0 24px}#nw-rsvp .tip h2{margin:0 0 14px;font:600 19px/1.3 sans-serif}#nw-rsvp .tip p{margin:0 0 10px}#nw-rsvp .tip b{color:var(--f);font-weight:600}' +
      '#nw-rsvp .tip .ok{display:block;width:100%;height:46px;margin-top:20px;border-radius:23px;background:var(--f);border-color:var(--f);color:#16100f;font:600 16px/1 sans-serif}' +
      '#nw-rsvp .set .foot{margin:16px 0 0;font-size:13px;line-height:1.5;opacity:.65}#nw-rsvp .set .note{margin:0 0 8px;font-size:13px;line-height:1.6;opacity:.85;white-space:pre-line}' +
      '#nw-rsvp .set .code{padding:10px;border:1px solid rgba(128,128,128,.5);border-radius:10px;font:12px/1.5 monospace;white-space:pre-wrap;word-break:break-all;user-select:text;-webkit-user-select:text}' +
      '#nw-rsvp .set .copy{display:block;width:100%;height:42px;margin-top:8px;border-radius:10px;font-size:15px}' +
      '#nw-rsvp .set .done{width:auto;height:40px;padding:0 22px;border-radius:20px;background:var(--f);border-color:var(--f);color:#16100f;font:600 15px/1 sans-serif}';
    document.head.appendChild(css);

    function seg(key, opts) {
      var h = '<div class="seg" data-k="' + key + '">';
      for (var k = 0; k < opts.length; k++) h += '<button type="button" data-v="' + opts[k][0] + '">' + opts[k][1] + '</button>';
      return h + '</div>';
    }
    function tog(key, label, note) { return '<button type="button" class="tog" data-t="' + key + '"><i></i><span>' + label + '<small>' + note + '</small></span></button>'; }
    // The reader's own mark: a word with its focus letter between the two guide marks.
    var MARK = '<svg width="30" height="30" viewBox="0 0 30 30" aria-hidden="true" style="display:block;margin:auto"><rect x="14" y="2" width="2" height="5" fill="var(--f,#FF5A4D)"/><rect x="14" y="23" width="2" height="5" fill="var(--f,#FF5A4D)"/>' +
      '<rect x="3" y="13" width="8" height="4" rx="2" fill="currentColor"/><rect x="12.5" y="13" width="5" height="4" rx="2" fill="var(--f,#FF5A4D)"/><rect x="19" y="13" width="8" height="4" rx="2" fill="currentColor"/></svg>';
    var go = document.createElement('button');
    go.id = 'nw-rsvp-go'; go.type = 'button'; go.innerHTML = MARK; go.setAttribute('aria-label', 'Open the speed reader');
    var o = document.createElement('div');
    o.id = 'nw-rsvp';
    o.innerHTML =
      '<div class="bar"><i></i></div><div class="meta"><span class="left"></span><span class="pct"></span><button data-a="set" type="button" aria-label="Settings">⚙</button></div>' +
      '<div class="mid"><div class="box"><span class="w"><span></span><b></b><span></span></span></div><div class="ctx"></div>' +
      '<div class="lb"><div class="ln"></div></div>' +
      '<button class="next" type="button">Next chapter</button></div>' +
      '<div class="keys"><button data-a="back" type="button" aria-label="Back">«</button><button data-a="slow" type="button" aria-label="Slower">−</button>' +
      '<div class="spd"><span></span><small>wpm</small></div>' +
      '<button data-a="fast" type="button" aria-label="Faster">+</button><button data-a="fwd" type="button" aria-label="Forward">»</button>' +
      '<button data-a="view" type="button" aria-label="Switch between one word and a few lines"></button>' +
      '<button data-a="close" type="button" aria-label="Close">✕</button></div>' +
      '<div class="set"><div class="sh"><h2>Settings</h2><button type="button" class="done">Done</button></div>' +
      '<h3>Words at a time</h3>' + seg('words', [[1, '1'], [2, '2'], [3, '3']]) +
      '<h3>Text size</h3>' + seg('size', [[0, 'S'], [1, 'M'], [2, 'L'], [3, 'XL']]) +
      '<h3>Pause at punctuation</h3>' + seg('pause', [[0, 'Off'], [1, 'Short'], [1.7, 'Long']]) +
      '<h3>Focus colour</h3>' + seg('hue', [['red', 'Red'], ['amber', 'Amber'], ['teal', 'Teal']]) +
      '<h3>Lines shown</h3>' + seg('lines', [[2, '2'], [3, '3'], [4, '4'], [5, '5']]) +
      '<h3>Lines move</h3>' + seg('auto', [[1, 'By itself'], [0, 'When I tap']]) +
      tog('smart', 'Smart speed', 'Slower for long, dense passages, names and numbers. Faster for quick dialogue. Slows for a moment after you step back.') +
      tog('skip', 'Skip notes and links', 'Leaves out translator notes, web links, repeated titles and divider lines.') +
      tog('match', 'Use LNReader’s colours and font', 'Off uses this reader’s own dark look.') +
      '<h3>Keep these settings for good</h3><p class="note"></p><div class="code"></div><button type="button" class="copy">Copy the line</button>' +
      '<p class="foot"></p></div>' +
      '<div class="tip"><div><h2>How it works</h2><p><b>Tap</b> to play or pause</p><p><b>Swipe up or down</b> to go faster or slower</p><p><b>Swipe right</b> to go back a sentence</p>' +
      '<p><b>≡</b> shows a few lines at a time</p><p><b>⚙</b> opens settings</p><button type="button" class="ok">Got it</button></div></div>';
    document.body.appendChild(go); document.body.appendChild(o);
    var q = function (s) { return o.querySelector(s); };
    var box = q('.box'), word = q('.w'), wl = word.children[0], wp = word.children[1], wr = word.children[2], ln = q('.ln');

    // Put the settings on screen: colours, sizes, and which buttons are lit.
    function apply() {
      var ls = Math.round(20 * SIZES[S.size]); LH = Math.round(ls * 1.65);
      o.style.setProperty('--f', HUES[S.hue]); o.style.setProperty('--ls', ls + 'px'); o.style.setProperty('--lh', LH + 'px'); o.style.setProperty('--n', S.lines);
      o.classList.toggle('match', !!S.match);
      o.classList.toggle('lines', S.view === 'lines'); o.classList.toggle('auto', S.view === 'lines' && !!S.auto);
      if (S.view === 'lines') q('[data-a=view]').innerHTML = MARK; else q('[data-a=view]').textContent = '≡';
      go.style.setProperty('--f', HUES[S.hue]);
      var b = o.querySelectorAll('.seg button');
      for (var k = 0; k < b.length; k++) b[k].classList.toggle('on', String(S[b[k].parentNode.getAttribute('data-k')]) === b[k].getAttribute('data-v'));
      var t = o.querySelectorAll('.tog');
      for (var j = 0; j < t.length; j++) { var on = !!S[t[j].getAttribute('data-t')]; t[j].classList.toggle('on', on); t[j].setAttribute('aria-pressed', on); }
      var line = 'window.nwRsvpSet=' + JSON.stringify(S) + ';', why = canStore ? 'Settings are remembered for this source. To use them everywhere' : 'This book\u2019s source cannot remember settings, so they reset when you leave. To keep them';
      if (viaInstaller) {
        q('.code').textContent = '// Speed reader for LNReader, from lab.numinousworks.com/reader\n// Your settings are on the next line.\n' + line + '\n' + INSTALLER;
        q('.note').textContent = why + ':\n1. Tap Copy my snippet.\n2. In LNReader, open More, Settings, Custom Code, and open your speed reader snippet.\n3. Delete everything in it.\n4. Paste and save.';
        q('.copy').textContent = 'Copy my snippet';
      } else {
        q('.code').textContent = line;
        q('.note').textContent = why + ':\n1. Tap Copy the line.\n2. In LNReader, open More, Settings, Custom Code, and open your speed reader snippet.\n3. Paste it as a new line at the very top, above the line that starts /* Speed reader. Not inside that block.\n4. Save.';
        q('.copy').textContent = 'Copy the line';
      }
      var real = actual();
      var wk = week();
      q('.foot').textContent = (real ? (canStore ? 'Today: ' : 'This visit: ') + stats.w.toLocaleString() + ' words read, at ' + real + ' words a minute in practice (pauses at punctuation included). ' : '') +
        (canStore && wk > stats.w ? 'Last 7 days: ' + wk.toLocaleString() + ' words. ' : '') +
        'Version ' + VERSION + '. Made by Numinous Works. An unofficial add-on for LNReader.';
    }
    // Words a minute actually achieved today while playing, once there is enough to go on.
    // Words read over the last seven days, today included. Older days are dropped.
    function week() {
      var sum = 0, now = Date.now();
      for (var d in stats.h) {
        var p = d.split('-'), age = (now - new Date(+p[0], p[1] - 1, +p[2]).getTime()) / 86400000;
        if (age < 7) sum += stats.h[d]; else delete stats.h[d];
      }
      return sum;
    }
    function actual() { return stats.ms > 20000 ? Math.round(stats.w / (stats.ms / 60000)) : 0; }

    // Parts of a page that are not the story.
    var NOTE = /^[\[(（【]?\s*((tl|t\/n|tn|ed|e\/n|pr|a\/n)\s*(note)?\s*[:：\])]|(translator|translated by|editor|edited by|proofreader|proofread by|author'?s? note|sponsored)\b[^.!?]{0,40}([:：\])]|$))/i;
    var NAV = /\b(previous chapter|next chapter|table of contents|patreon|ko-?fi|discord|paypal|advanced chapters)\b/i;
    function notStory(el, text, seen) {
      var t = text.replace(/\s+/g, ' ').trim();
      if (!/[A-Za-z0-9\u00C0-\uFFFF]/.test(t)) return true;                       // divider lines such as * * *
      var key = t.toLowerCase();
      if (seen.length < 6 && t.length < 120) { if (seen.indexOf(key) >= 0) return true; seen.push(key); }   // a title printed twice
      if (NOTE.test(t)) return true;
      if (t.length < 140 && NAV.test(t)) return true;
      var links = el.querySelectorAll ? el.querySelectorAll('a') : [], lt = 0;
      for (var k = 0; k < links.length; k++) lt += (links[k].innerText || '').length;
      return lt > 0 && lt >= t.length * 0.6;                                      // a paragraph that is mostly links
    }
    // The chapter on screen, as paragraphs. Read again at every start, because
    // the app replaces the chapter's elements when it changes chapter.
    function load() {
      var root = (window.reader && reader.chapterElement) || document.querySelector('#LNReader-chapter');
      W = []; blockOf = []; sentStart = []; paraEnd = []; blocks = []; spans = []; marked = 0; ln.textContent = '';
      chapId = window.reader && reader.chapter ? reader.chapter.id : null; sent = -1; slowTo = -1;
      if (!root) return;
      var els = [], seen = [], all = root.querySelectorAll('p,h1,h2,h3,h4,h5,h6,li,blockquote,div,td');
      for (var k = 0; k < all.length; k++) if (!all[k].querySelector('p,h1,h2,h3,h4,h5,h6,li,blockquote,div,td') && /\S/.test(all[k].innerText || '')) els.push(all[k]);
      if (!els.length) els = [root];
      for (var b = 0; b < els.length; b++) {
        var text = els[b].innerText || '';
        if (S.skip && els.length > 1 && notStory(els[b], text, seen)) continue;
        var paras = text.split(/\n+/), had = W.length;
        for (var p = 0; p < paras.length; p++) {
          var ws = paras[p].replace(/([—–])(?=\S)/g, '$1 ').split(/\s+/), start = 1, any = false;
          for (var n = 0; n < ws.length; n++) {
            if (!ws[n]) continue;
            if (S.skip && (/^(https?:\/\/|www\.)/i.test(ws[n]) || /^\[\d+\]$/.test(ws[n]) || /^[*_=~#•·\-]+$/.test(ws[n]))) continue;
            W.push(ws[n]); blockOf.push(blocks.length); sentStart.push(start); paraEnd.push(0); any = true;
            start = SENT.test(ws[n]) ? 1 : 0;
          }
          if (any) paraEnd[W.length - 1] = 1;
        }
        if (W.length > had) blocks.push(els[b]);
      }
      weigh();
    }
    // How long each word stays, as a share of one plain word. Kept as running totals so the
    // time left is exact. Smart speed changes these weights paragraph by paragraph.
    function weigh() {
      cum = [0];
      var a = 0;
      while (a < W.length) {
        var z = a; while (z < W.length - 1 && !paraEnd[z]) z++;
        var f = 1;
        if (S.smart) {
          var len = z - a + 1, sents = 0;
          for (var k = a; k <= z; k++) if (sentStart[k]) sents++;
          if (/^["“‘'「『«]/.test(W[a]) && len <= 40) f = 0.9;          // quick dialogue
          else if (len / Math.max(1, sents) > 20) f = 1.14;            // long sentences
          else if (len > 90) f = 1.07;                                 // a long paragraph
        }
        for (var j = a; j <= z; j++) {
          var x = 1, t = W[j];
          if (t.length > 8) x += Math.min(0.6, (t.length - 8) * 0.1);
          if (SENT.test(t)) x += 1.1 * S.pause; else if (SOFT.test(t)) x += 0.5 * S.pause;
          if (paraEnd[j]) x += 0.9 * S.pause;
          if (S.smart) { if (/\d/.test(t)) x += 0.3; else if (!sentStart[j] && /^["“‘'(]?[A-Z\u00C0-\u00DE][a-z\u00DF-\u00FF]/.test(t)) x += 0.2; }
          cum.push(cum[j] + x * f);
        }
        a = z + 1;
      }
    }
    // Tell the app how far the reading has got, the way its own scrolling does. At 97% or more
    // the app marks the chapter as read.
    function report(pct) {
      if (pct == null) pct = W.length > 1 ? Math.max(1, Math.floor(i / (W.length - 1) * 100)) : 100;
      if (pct === sent || chapId == null) return;
      sent = pct;
      try { reader.post({ type: 'save', chapterId: chapId, data: pct }); } catch (e) {}
    }
    function finish() { pause(); q('.next').style.display = 'block'; report(100); }
    // Where to begin: the sentence last read here if its paragraph is still on screen,
    // otherwise the first word of the first paragraph that is on screen.
    function firstVisible() {
      if (last && last.el.isConnected && blocks[blockOf[last.i]] === last.el) {
        var lr = last.el.getBoundingClientRect();
        if (lr.bottom > 0 && lr.top < window.innerHeight) { var s = last.i; while (s > 0 && !sentStart[s]) s--; return s; }
      }
      for (var b = 0; b < blocks.length; b++) {
        var r = blocks[b].getBoundingClientRect();
        if (r.bottom > 60 && r.right > 0 && r.left < window.innerWidth) { var k = blockOf.indexOf(b); return k < 0 ? 0 : k; }
      }
      return 0;
    }

    function chunk(at) {
      var n = 1, c = W[at].length, max = S.view === 'word' ? S.words : 1;
      while (n < max && at + n < W.length && !paraEnd[at + n - 1] && !SENT.test(W[at + n - 1]) && !SOFT.test(W[at + n - 1]) && c + 1 + W[at + n].length <= 24) { c += 1 + W[at + n].length; n++; }
      return n;
    }
    function pivot(s) {
      var lead = s.match(/^[^A-Za-z0-9\u00C0-\uFFFF]*/)[0].length;
      var core = s.slice(lead).replace(/[^A-Za-z0-9\u00C0-\uFFFF]+$/, '').length;
      var at = core <= 1 ? 0 : core <= 5 ? 1 : core <= 9 ? 2 : core <= 13 ? 3 : 4;
      return Math.min(s.length - 1, lead + at);
    }
    // Word view: one word, its focus letter always on the same vertical line.
    function drawWord(n) {
      var ws = W.slice(i, i + n), str = ws.join(' '), m = Math.floor((n - 1) / 2), at = pivot(ws[m]);
      for (var k = 0; k < m; k++) at += ws[k].length + 1;
      wl.textContent = str.slice(0, at); wp.textContent = str.charAt(at); wr.textContent = str.slice(at + 1);
      var width = box.clientWidth, x = Math.round(width * (n > 1 ? 0.44 : 0.36)), fs = Math.min(width * 0.115, 64) * SIZES[S.size];
      for (var pass = 0; pass < 2; pass++) {
        word.style.fontSize = fs + 'px';
        var l = wl.getBoundingClientRect().width, p = wp.getBoundingClientRect().width, r = wr.getBoundingClientRect().width;
        var fit = Math.min(1, (x - 8) / (l + p / 2), (width - x - 8) / (r + p / 2));
        if (pass === 0 && fit < 1) { fs = Math.max(12, fs * fit); continue; }
        // Measured from where the word really sits, so the app's own text alignment cannot shift it.
        word.style.transform = 'none';
        var pr = wp.getBoundingClientRect();
        word.style.transform = 'translateX(' + (x - (pr.left + pr.width / 2 - box.getBoundingClientRect().left)) + 'px)';
        break;
      }
      box.style.setProperty('--x', x + 'px');
      if (!playing) {
        var a = i, z = i + n;
        while (a > 0 && !sentStart[a] && i - a < 40) a--;
        while (z < W.length && !sentStart[z] && z - i < 40) z++;
        var ctx = q('.ctx'); ctx.textContent = '';
        ctx.appendChild(document.createTextNode(W.slice(a, i).join(' ') + ' '));
        var cur = document.createElement('b'); cur.textContent = str; ctx.appendChild(cur);
        ctx.appendChild(document.createTextNode(' ' + W.slice(i + n, z).join(' ')));
      }
    }
    // Lines view: the whole chapter is laid out once; a window a few lines tall slides over it.
    function drawLines() {
      if (!spans.length) {
        var p = document.createElement('p');
        for (var k = 0; k < W.length; k++) {
          var s = document.createElement('span'); s.textContent = W[k];
          p.appendChild(s); p.appendChild(document.createTextNode(' ')); spans.push(s);
          if (paraEnd[k]) { ln.appendChild(p); p = document.createElement('p'); }
        }
        if (p.firstChild) ln.appendChild(p);
        marked = 0;
      }
      var y = spans[i].offsetTop;
      if (S.auto) {
        for (var a = marked; a < i; a++) spans[a].className = 'done';
        for (var b = i; b <= marked && b < spans.length; b++) spans[b].className = '';
        spans[i].className = 'cur'; marked = i;
        y -= Math.floor((S.lines - 1) / 2) * LH;
      }
      ln.style.transform = 'translateY(' + (-y) + 'px)';
    }
    // Lines view, moving on a tap: go one window of lines forward or back.
    function page(dir) {
      if (!spans.length) drawLines();
      var want = spans[i].offsetTop + dir * S.lines * LH, k = i;
      if (dir > 0) {
        while (k < spans.length && spans[k].offsetTop < want - 1) k++;
        if (k >= spans.length) { finish(); return; }
      } else { while (k > 0 && spans[k - 1].offsetTop >= want - 1) k--; }
      q('.next').style.display = 'none';
      i = k; show();
    }
    function show() {
      if (!W.length) return;
      if (S.view === 'lines') drawLines(); else drawWord(chunk(i));
      var done = W.length > 1 ? i / (W.length - 1) : 1, mins = (cum[W.length] - cum[i]) / S.wpm, real = actual();
      q('.bar i').style.width = (done * 100).toFixed(1) + '%';
      q('.pct').textContent = Math.round(done * 100) + '%';
      q('.left').textContent = (mins < 1 ? 'Under a minute left' : Math.round(mins) + ' min left') + (real && !playing ? ' \u00b7 really ' + real + ' wpm' : '');
      q('.spd span').textContent = S.wpm;
      if (sent !== 100) report(); // once finished, a chapter stays finished
    }
    function tick() {
      if (!playing) return;
      show();
      var n = chunk(i), slow = (1 + 0.6 * Math.max(0, (4 - ramp++) / 4)) * (i < slowTo ? 1.18 : 1);
      var wait = (cum[i + n] - cum[i]) * 60000 / S.wpm * slow;
      due += wait;
      timer = setTimeout(function () {
        if (stats.d !== today()) stats = { d: today(), w: 0, ms: 0, h: stats.h || {} };
        stats.w += n; stats.ms += wait; stats.h[stats.d] = stats.w;
        if (i + n >= W.length) { finish(); return; }
        i += n; tick();
      }, Math.max(0, due - performance.now()));
    }
    function play() {
      if (playing || !W.length || tapLines()) return;
      if (i >= W.length - 1) i = 0;
      q('.next').style.display = 'none';
      playing = true; ramp = 0; due = performance.now(); o.classList.add('playing'); tick();
    }
    function pause() { if (!playing) return; playing = false; clearTimeout(timer); o.classList.remove('playing'); keep(); show(); }
    function jump(to) {
      i = Math.max(0, Math.min(W.length - 1, to));
      if (playing) { clearTimeout(timer); ramp = 0; due = performance.now(); tick(); } else show();
    }
    function sentence(dir) {
      if (tapLines()) return page(dir);
      var k = i;
      if (dir < 0) { while (k > 0 && !sentStart[k]) k--; if (i - k < 3) { k--; while (k > 0 && !sentStart[k]) k--; } if (S.smart) slowTo = i + 40; }
      else { k++; while (k < W.length - 1 && !sentStart[k]) k++; }
      jump(k);
    }
    function speed(d) { S.wpm = Math.max(MIN, Math.min(MAX, S.wpm + d)); keep(); if (playing) q('.spd span').textContent = S.wpm; else show(); }
    function setView(v) {
      var was = playing; pause();
      S.view = v; keep(); apply();
      show();
      if (was) play();
    }
    // A setting changed in the panel.
    function change(key, val) {
      S[key] = val; keep();
      if (key === 'skip') {                       // the word list itself changes: keep the place by paragraph
        var el = blocks[blockOf[i]]; load();
        var b = blocks.indexOf(el), k = b < 0 ? -1 : blockOf.indexOf(b); i = k < 0 ? Math.min(i, Math.max(0, W.length - 1)) : k;
      } else if (key === 'smart' || key === 'pause') weigh();
      apply(); show();
    }
    // The app's own top and bottom bars sit above this reader and would cover its buttons.
    // If they are showing, ask the app to put them away, as a tap on the chapter would.
    function hideBars() {
      try { if (window.reader && reader.hidden && reader.hidden.val === false) { reader.post({ type: 'hide' }); return true; } } catch (e) {}
      return false;
    }
    // Copy the settings line. The app's page often has no clipboard access, so fall back to
    // selecting the line, which the reader can then copy with a long press.
    function copyLine() {
      var el = q('.code'), btn = q('.copy'), done = function () { btn.textContent = viaInstaller ? 'Copied. Now replace your snippet with it' : 'Copied. Paste it at the very top of your snippet'; };
      var manual = function () {
        var ok = false;
        try { var r = document.createRange(); r.selectNodeContents(el); var s = getSelection(); s.removeAllRanges(); s.addRange(r); ok = document.execCommand('copy'); } catch (e) {}
        if (ok) done(); else btn.textContent = 'Press and hold the text above, then Copy';
      };
      try { navigator.clipboard.writeText(el.textContent).then(done, manual); } catch (e) { manual(); }
    }
    function start(fromTop) {
      load();
      if (!W.length) { alert('Speed reader: no text found in this chapter.'); return; }
      i = fromTop ? 0 : firstVisible();
      hideBars();
      open = true; o.classList.add('on'); o.classList.remove('setting'); o.classList.toggle('tipping', !!S.hint && !waitingNext); go.style.display = 'none'; q('.next').style.display = 'none';
      setView(S.view);
    }
    function close() {
      pause(); open = false; o.classList.remove('on'); go.style.display = '';
      // Scroll the chapter to where reading stopped, so the app saves that as progress.
      var el = blocks[blockOf[i]], end = sent === 100;
      last = el ? { el: el, i: i } : null;
      try { if (el && el.isConnected && !(window.reader && reader.generalSettings.val.pageReader)) el.scrollIntoView({ block: end ? 'start' : 'center' }); } catch (e) {}
      // The app saves its own figure after that scroll; a finished chapter stays finished.
      if (end) setTimeout(function () { sent = -1; report(100); }, 700);
    }

    // Nothing inside the overlay may reach the app's own tap and swipe handlers.
    var quiet = function (e) { e.stopPropagation(); };
    ['click', 'touchstart', 'touchmove', 'touchend', 'pointermove'].forEach(function (t) { o.addEventListener(t, quiet); go.addEventListener(t, quiet); });
    go.addEventListener('click', function () { start(false); });
    var down = null;
    o.addEventListener('pointerdown', function (e) { e.stopPropagation(); down = hideBars() || e.target.closest('button,.set,.tip') ? null : { x: e.clientX, y: e.clientY };
      if (e.target.closest('.tip')) { o.classList.remove('tipping'); S.hint = 0; keep(); }   // any touch puts the how-to away for good
    });
    o.addEventListener('pointerup', function (e) {
      e.stopPropagation();
      if (!down) return;
      var dx = e.clientX - down.x, dy = e.clientY - down.y, ax = Math.abs(dx), ay = Math.abs(dy); down = null;
      if (ax < 12 && ay < 12) { if (tapLines()) page(1); else if (playing) pause(); else play(); }
      else if (ay > 36 && ay > ax * 1.3) speed(dy < 0 ? STEP : -STEP);
      else if (ax > 36 && ax > ay * 1.3) sentence(dx > 0 ? -1 : 1);
    });
    o.addEventListener('click', function (e) {
      var b = e.target.closest('button'); if (!b) return;
      var a = b.getAttribute('data-a'), k = b.parentNode.getAttribute('data-k'), t = b.getAttribute('data-t');
      if (a === 'back') sentence(-1); else if (a === 'fwd') sentence(1); else if (a === 'slow') speed(-STEP); else if (a === 'fast') speed(STEP);
      else if (a === 'view') setView(S.view === 'lines' ? 'word' : 'lines'); else if (a === 'close') close();
      else if (a === 'set') { pause(); apply(); o.classList.add('setting'); q('.set').scrollTop = 0; }
      else if (k) { var v = b.getAttribute('data-v'); change(k, typeof S[k] === 'number' ? parseFloat(v) : v); }
      else if (t) change(t, S[t] ? 0 : 1);
      else if (b.className === 'copy') copyLine();
      else if (b.className === 'done') { o.classList.remove('setting'); show(); }
    });
    // End of chapter: ask the app for the next one, then carry on in it.
    q('.next').addEventListener('click', function () {
      if (!(window.reader && reader.post)) return;
      sent = -1; report(100);
      waitingNext = true; reader.post({ type: 'next' });
    });
    document.addEventListener('ln:chapter-change', function () {
      if (!open || !waitingNext) return;
      waitingNext = false;
      setTimeout(function () { start(true); }, 500);
    });
    apply();
  })();
}
