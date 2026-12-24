/* Speed reader for LNReader, from lab.numinousworks.com/reader
   This short installer fetches the newest reader each time a chapter opens, so you never paste again.
   Offline it uses the last copy it fetched, where the app allows storage. */
if (!window.__nwRsvpL) { window.__nwRsvpL = 1; (function () {
  var u = 'https://lab.numinousworks.com/reader/lnreader.js', k = 'nwRsvpCode', run = function (t) { (0, eval)(t); };
  fetch(u, { cache: 'no-cache' }).then(function (r) { if (!r.ok) throw 0; return r.text(); })
    .then(function (t) { try { localStorage.setItem(k, t); } catch (e) {} run(t); })
    .catch(function () { try { var t = localStorage.getItem(k); if (t) run(t); } catch (e) {} });
})(); }
