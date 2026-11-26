// Quran challenge online prototype - zero-dependency node server. v2 hardened.
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const PORT = process.env.PORT || 8317;
const ROOT = __dirname;
const ROOM_IDLE_MS = 2 * 60 * 60 * 1000;   // rooms expire after 2h idle
const MAX_ROOMS = 200;
const JOIN_FAIL_LIMIT = 8, JOIN_FAIL_WINDOW_MS = 10 * 60 * 1000; // per-IP bad-code tries

const QURAN = [{"n":1,"name":"الفاتحة","ayahs":["بِسْمِ ٱللَّهِ ٱلرَّحْمَٰنِ ٱلرَّحِيمِ","ٱلْحَمْدُ لِلَّهِ رَبِّ ٱلْعَٰلَمِينَ","ٱلرَّحْمَٰنِ ٱلرَّحِيمِ","مَٰلِكِ يَوْمِ ٱلدِّينِ","إِيَّاكَ نَعْبُدُ وَإِيَّاكَ نَسْتَعِينُ","ٱهْدِنَا ٱلصِّرَٰطَ ٱلْمُسْتَقِيمَ","صِرَٰطَ ٱلَّذِينَ أَنْعَمْتَ عَلَيْهِمْ غَيْرِ ٱلْمَغْضُوبِ عَلَيْهِمْ وَلَا ٱلضَّآلِّينَ"]},{"n":103,"name":"العصر","ayahs":["وَٱلْعَصْرِ","إِنَّ ٱلْإِنسَٰنَ لَفِى خُسْرٍ","إِلَّا ٱلَّذِينَ ءَامَنُوا۟ وَعَمِلُوا۟ ٱلصَّٰلِحَٰتِ وَتَوَاصَوْا۟ بِٱلْحَقِّ وَتَوَاصَوْا۟ بِٱلصَّبْرِ"]},{"n":105,"name":"الفيل","ayahs":["أَلَمْ تَرَ كَيْفَ فَعَلَ رَبُّكَ بِأَصْحَٰبِ ٱلْفِيلِ","أَلَمْ يَجْعَلْ كَيْدَهُمْ فِى تَضْلِيلٍۢ","وَأَرْسَلَ عَلَيْهِمْ طَيْرًا أَبَابِيلَ","تَرْمِيهِم بِحِجَارَةٍۢ مِّن سِجِّيلٍۢ","فَجَعَلَهُمْ كَعَصْفٍۢ مَّأْكُولٍۭ"]},{"n":106,"name":"قريش","ayahs":["لِإِيلَٰفِ قُرَيْشٍ","إِۦلَٰفِهِمْ رِحْلَةَ ٱلشِّتَآءِ وَٱلصَّيْفِ","فَلْيَعْبُدُوا۟ رَبَّ هَٰذَا ٱلْبَيْتِ","ٱلَّذِىٓ أَطْعَمَهُم مِّن جُوعٍۢ وَءَامَنَهُم مِّنْ خَوْفٍۭ"]},{"n":107,"name":"الماعون","ayahs":["أَرَءَيْتَ ٱلَّذِى يُكَذِّبُ بِٱلدِّينِ","فَذَٰلِكَ ٱلَّذِى يَدُعُّ ٱلْيَتِيمَ","وَلَا يَحُضُّ عَلَىٰ طَعَامِ ٱلْمِسْكِينِ","فَوَيْلٌۭ لِّلْمُصَلِّينَ","ٱلَّذِينَ هُمْ عَن صَلَاتِهِمْ سَاهُونَ","ٱلَّذِينَ هُمْ يُرَآءُونَ","وَيَمْنَعُونَ ٱلْمَاعُونَ"]},{"n":108,"name":"الكوثر","ayahs":["إِنَّآ أَعْطَيْنَٰكَ ٱلْكَوْثَرَ","فَصَلِّ لِرَبِّكَ وَٱنْحَرْ","إِنَّ شَانِئَكَ هُوَ ٱلْأَبْتَرُ"]},{"n":109,"name":"الكافرون","ayahs":["قُلْ يَٰٓأَيُّهَا ٱلْكَٰفِرُونَ","لَآ أَعْبُدُ مَا تَعْبُدُونَ","وَلَآ أَنتُمْ عَٰبِدُونَ مَآ أَعْبُدُ","وَلَآ أَنَا۠ عَابِدٌۭ مَّا عَبَدتُّمْ","وَلَآ أَنتُمْ عَٰبِدُونَ مَآ أَعْبُدُ","لَكُمْ دِينُكُمْ وَلِىَ دِينِ"]},{"n":110,"name":"النصر","ayahs":["إِذَا جَآءَ نَصْرُ ٱللَّهِ وَٱلْفَتْحُ","وَرَأَيْتَ ٱلنَّاسَ يَدْخُلُونَ فِى دِينِ ٱللَّهِ أَفْوَاجًۭا","فَسَبِّحْ بِحَمْدِ رَبِّكَ وَٱسْتَغْفِرْهُ ۚ إِنَّهُۥ كَانَ تَوَّابًۢا"]},{"n":111,"name":"المسد","ayahs":["تَبَّتْ يَدَآ أَبِى لَهَبٍۢ وَتَبَّ","مَآ أَغْنَىٰ عَنْهُ مَالُهُۥ وَمَا كَسَبَ","سَيَصْلَىٰ نَارًۭا ذَاتَ لَهَبٍۢ","وَٱمْرَأَتُهُۥ حَمَّالَةَ ٱلْحَطَبِ","فِى جِيدِهَا حَبْلٌۭ مِّن مَّسَدٍۭ"]},{"n":112,"name":"الإخلاص","ayahs":["قُلْ هُوَ ٱللَّهُ أَحَدٌ","ٱللَّهُ ٱلصَّمَدُ","لَمْ يَلِدْ وَلَمْ يُولَدْ","وَلَمْ يَكُن لَّهُۥ كُفُوًا أَحَدٌۢ"]},{"n":113,"name":"الفلق","ayahs":["قُلْ أَعُوذُ بِرَبِّ ٱلْفَلَقِ","مِن شَرِّ مَا خَلَقَ","وَمِن شَرِّ غَاسِقٍ إِذَا وَقَبَ","وَمِن شَرِّ ٱلنَّفَّٰثَٰتِ فِى ٱلْعُقَدِ","وَمِن شَرِّ حَاسِدٍ إِذَا حَسَدَ"]},{"n":114,"name":"الناس","ayahs":["قُلْ أَعُوذُ بِرَبِّ ٱلنَّاسِ","مَلِكِ ٱلنَّاسِ","إِلَٰهِ ٱلنَّاسِ","مِن شَرِّ ٱلْوَسْوَاسِ ٱلْخَنَّاسِ","ٱلَّذِى يُوَسْوِسُ فِى صُدُورِ ٱلنَّاسِ","مِنَ ٱلْجِنَّةِ وَٱلنَّاسِ"]}];
const rooms = new Map();
const joinFails = new Map(); // ip -> {count, resetAt}

function rid(n = 16) { return crypto.randomBytes(n).toString('hex'); }
function makeCode() { let c; do { c = String(1000 + Math.floor(Math.random() * 9000)); } while (rooms.has(c)); return c; }
function shuffle(a) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }

function genQuestions(count) {
  const pool = [];
  for (const s of QURAN) for (let i = 0; i < s.ayahs.length - 1; i++) pool.push({ s, i });
  shuffle(pool);
  const qs = [];
  for (const { s, i } of pool.slice(0, count)) {
    const correct = s.ayahs[i + 1];
    const wrongs = new Set();
    while (wrongs.size < 3) {
      const ws = QURAN[Math.floor(Math.random() * QURAN.length)];
      const wa = ws.ayahs[Math.floor(Math.random() * ws.ayahs.length)];
      if (wa !== correct && wa !== s.ayahs[i]) wrongs.add(wa);
    }
    const options = shuffle([correct, ...wrongs]);
    qs.push({ surahName: s.name, prompt: s.ayahs[i], options, correctIndex: options.indexOf(correct) });
  }
  return qs;
}

// viewer: {role:'teacher'} | {role:'player', player} | null
function viewFor(room, token) {
  if (token && token === room.teacherToken) return { role: 'teacher' };
  const p = token && [...room.players.values()].find(p => p.token === token);
  if (p) return { role: 'player', player: p };
  return null;
}

function stateFor(room, viewer) {
  const q = room.questions[room.qIndex];
  const base = {
    code: room.code, status: room.status, qIndex: room.qIndex, total: room.questions.length,
    timerSec: room.timerSec, playerCount: room.players.size,
    answeredCount: q ? [...room.players.values()].filter(p => p.answers[room.qIndex] !== undefined).length : 0,
    question: (room.status === 'question' || room.status === 'reveal') && q ? { prompt: q.prompt, surahName: q.surahName, options: q.options } : null,
  };
  if (viewer.role === 'teacher') {
    base.correctIndex = (room.status === 'reveal' || room.status === 'done') && q ? q.correctIndex : null;
    base.players = [...room.players.values()].map(p => ({ name: p.name, score: p.score, answered: q ? p.answers[room.qIndex] !== undefined : false, lastCorrect: p.lastCorrect }));
  } else {
    // player view: no other students' scores or answers
    if (room.status === 'lobby') base.playerNames = [...room.players.values()].map(p => p.name);
    if (room.status === 'reveal' && q) base.correctIndex = q.correctIndex;
    const me = viewer.player;
    base.me = { name: me.name, answered: q ? me.answers[room.qIndex] !== undefined : false, lastCorrect: me.lastCorrect, score: me.score };
    if (room.status === 'done') {
      const sorted = [...room.players.values()].sort((a, b) => b.score - a.score);
      base.me.rank = sorted.findIndex(p => p.id === me.id) + 1;
    }
  }
  return base;
}

function push(room) {
  for (const l of room.listeners) { try { l.res.write('data: ' + JSON.stringify(stateFor(room, l.viewer)) + '\n\n'); } catch (e) {} }
}
function touch(room) { room.lastActivity = Date.now(); }

setInterval(() => {
  const now = Date.now();
  for (const [code, room] of rooms) if (now - room.lastActivity > ROOM_IDLE_MS) { for (const l of room.listeners) { try { l.res.end(); } catch (e) {} } rooms.delete(code); }
}, 60 * 1000).unref();

function readBody(req) { return new Promise(r => { let b = ''; req.on('data', c => b += c); req.on('end', () => { try { r(JSON.parse(b || '{}')); } catch (e) { r({}); } }); }); }
const FILES = {
  "student.html": "<!DOCTYPE html><html lang=\"ar\" dir=\"rtl\"><head>\n<meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width, initial-scale=1\">\n<title>\u062a\u062d\u062f\u064a \u0642\u0631\u0622\u0646\u064a - \u0627\u0644\u0637\u0627\u0644\u0628</title>\n<link href=\"https://fonts.googleapis.com/css2?family=IBM+Plex+Sans+Arabic:wght@400;600;700&family=Amiri+Quran&display=swap\" rel=\"stylesheet\">\n<link rel=\"stylesheet\" href=\"style.css\">\n</head><body>\n<div class=\"card\">\n  <h1>\u2694\ufe0f \u0627\u0644\u062a\u062d\u062f\u064a \u0627\u0644\u0642\u0631\u0622\u0646\u064a</h1>\n  <p class=\"sub\">\u0634\u0627\u0634\u0629 \u0627\u0644\u0637\u0627\u0644\u0628 (\u0646\u0633\u062e\u0629 \u062a\u062c\u0631\u064a\u0628\u064a\u0629 \u0639\u0644\u0649 \u0627\u0644\u0625\u0646\u062a\u0631\u0646\u062a)</p>\n\n  <div id=\"join\">\n    <label>\u0643\u0648\u062f \u0627\u0644\u063a\u0631\u0641\u0629 (\u0664 \u0623\u0631\u0642\u0627\u0645)</label>\n    <input id=\"code\" inputmode=\"numeric\" maxlength=\"4\" placeholder=\"\u0645\u062b\u0627\u0644: 4821\">\n    <label>\u0627\u0633\u0645\u0643 \u0623\u0648 \u0644\u0642\u0628\u0643</label>\n    <input id=\"name\" maxlength=\"20\" placeholder=\"\u0645\u062b\u0627\u0644: \u0623\u0645\u064a\u0646\">\n    <p id=\"jerr\" class=\"status-line hidden\" style=\"color:#ff8a8a\"></p>\n    <button id=\"joinBtn\">\u062f\u062e\u0648\u0644</button>\n    <p class=\"muted\">\u0644\u0627 \u062d\u0633\u0627\u0628 \u0648\u0644\u0627 \u0628\u0631\u064a\u062f \u2014 \u0627\u0644\u0627\u0633\u0645 \u064a\u0638\u0647\u0631 \u0644\u0644\u0623\u0633\u062a\u0627\u0630 \u0641\u0642\u0637 \u0623\u062b\u0646\u0627\u0621 \u0627\u0644\u062a\u062d\u062f\u064a</p>\n  </div>\n\n  <div id=\"wait\" class=\"hidden\">\n    <p class=\"status-line\">\u2705 \u062f\u062e\u0644\u062a \u0627\u0644\u063a\u0631\u0641\u0629 <b id=\"mycode\"></b></p>\n    <p class=\"status-line\">\u0627\u0646\u062a\u0638\u0631 \u0627\u0644\u0623\u0633\u062a\u0627\u0630 \u064a\u0628\u062f\u0623 \u0627\u0644\u062a\u062d\u062f\u064a\u2026</p>\n    <div id=\"plist\"></div>\n  </div>\n\n  <div id=\"play\" class=\"hidden\">\n    <p class=\"progress\" id=\"qprog\"></p>\n    <p class=\"status-line\">\u0623\u0643\u0645\u0644 \u0627\u0644\u0622\u064a\u0629:</p>\n    <div class=\"qbox\" id=\"qprompt\"></div>\n    <div id=\"opts\"></div>\n    <p class=\"status-line hidden\" id=\"waitOthers\">\u0633\u062c\u0651\u0644\u0646\u0627 \u0625\u062c\u0627\u0628\u062a\u0643\u060c \u0627\u0646\u062a\u0638\u0631 \u0627\u0644\u0623\u0633\u062a\u0627\u0630\u2026</p>\n  </div>\n\n  <div id=\"feedback\" class=\"hidden\">\n    <p class=\"status-line\" id=\"fbline\"></p>\n    <div class=\"qbox\" id=\"fbox\"></div>\n  </div>\n\n  <div id=\"done\" class=\"hidden\">\n    <h1>\u0627\u0646\u062a\u0647\u0649 \u0627\u0644\u062a\u062d\u062f\u064a</h1>\n    <p class=\"status-line\" id=\"myscore\"></p>\n  </div>\n  <p class=\"muted\" id=\"conn\">\u2026</p>\n</div>\n<script src=\"student.js\"></script>\n</body></html>\n",
  "teacher.html": "<!DOCTYPE html><html lang=\"ar\" dir=\"rtl\"><head>\n<meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width, initial-scale=1\">\n<title>\u062a\u062d\u062f\u064a \u0642\u0631\u0622\u0646\u064a - \u0627\u0644\u0623\u0633\u062a\u0627\u0630</title>\n<link href=\"https://fonts.googleapis.com/css2?family=IBM+Plex+Sans+Arabic:wght@400;600;700&family=Amiri+Quran&display=swap\" rel=\"stylesheet\">\n<link rel=\"stylesheet\" href=\"style.css\">\n</head><body>\n<div class=\"card\">\n  <h1>\u2694\ufe0f \u0627\u0644\u062a\u062d\u062f\u064a \u0627\u0644\u0642\u0631\u0622\u0646\u064a</h1>\n  <p class=\"sub\">\u0634\u0627\u0634\u0629 \u0627\u0644\u0623\u0633\u062a\u0627\u0630 (\u0646\u0633\u062e\u0629 \u062a\u062c\u0631\u064a\u0628\u064a\u0629 \u0639\u0644\u0649 \u0627\u0644\u0625\u0646\u062a\u0631\u0646\u062a)</p>\n\n  <div id=\"setup\">\n    <label>\u0639\u062f\u062f \u0627\u0644\u0623\u0633\u0626\u0644\u0629</label>\n    <select id=\"count\"><option>5</option><option>10</option></select>\n    <label>\u0648\u0642\u062a \u0627\u0644\u0633\u0624\u0627\u0644 (\u062b\u0648\u0627\u0646\u064a\u060c 0 = \u0628\u062f\u0648\u0646)</label>\n    <input id=\"timerSec\" type=\"number\" value=\"0\" min=\"0\">\n    <button id=\"createBtn\">\u0625\u0646\u0634\u0627\u0621 \u063a\u0631\u0641\u0629 \u062a\u062d\u062f\u064d\u0651</button>\n    <p class=\"muted\">\u0623\u0633\u0626\u0644\u0629 \u00ab\u0623\u0643\u0645\u0644 \u0627\u0644\u0622\u064a\u0629\u00bb \u0645\u0646 \u0627\u0644\u0633\u0648\u0631 \u0627\u0644\u0642\u0635\u064a\u0631\u0629 \u2014 \u0646\u0641\u0633 \u0627\u0644\u0646\u0635 \u0627\u0644\u0645\u0648\u062c\u0648\u062f \u0641\u064a \u062a\u0637\u0628\u064a\u0642\u0643</p>\n  </div>\n\n  <div id=\"lobby\" class=\"hidden\">\n    <p class=\"status-line\">\u0623\u0639\u0637\u0650 \u0647\u0630\u0627 \u0627\u0644\u0643\u0648\u062f \u0644\u0644\u062a\u0644\u0627\u0645\u064a\u0630:</p>\n    <div class=\"code-big\" id=\"codeBox\"></div>\n    <p class=\"status-line\">\u0627\u0644\u0645\u0634\u0627\u0631\u0643\u0648\u0646 (<span id=\"pcount\">0</span>):</p>\n    <div id=\"plist\"></div>\n    <button id=\"startBtn\">\u0627\u0628\u062f\u0623 \u0627\u0644\u062a\u062d\u062f\u064a</button>\n  </div>\n\n  <div id=\"game\" class=\"hidden\">\n    <p class=\"progress\" id=\"qprog\"></p>\n    <div class=\"qbox\" id=\"qprompt\"></div>\n    <div id=\"tally\" class=\"status-line\"></div>\n    <div id=\"revealBox\" class=\"hidden\">\n      <div class=\"qbox\" id=\"correctBox\" style=\"border-color:#2ea043\"></div>\n      <div id=\"perPlayer\"></div>\n    </div>\n    <button id=\"revealBtn\">\u0623\u0638\u0647\u0631 \u0627\u0644\u0625\u062c\u0627\u0628\u0629</button>\n    <button id=\"nextBtn\" class=\"hidden\">\u0627\u0644\u0633\u0624\u0627\u0644 \u0627\u0644\u062a\u0627\u0644\u064a</button>\n  </div>\n\n  <div id=\"done\" class=\"hidden\">\n    <h1>\u0627\u0644\u0646\u062a\u0627\u0626\u062c \u0627\u0644\u0646\u0647\u0627\u0626\u064a\u0629</h1>\n    <table><thead><tr><th>\u0627\u0644\u062a\u0631\u062a\u064a\u0628</th><th>\u0627\u0644\u0637\u0627\u0644\u0628</th><th>\u0627\u0644\u0646\u0642\u0627\u0637</th></tr></thead><tbody id=\"resultsBody\"></tbody></table>\n  </div>\n  <p class=\"muted\" id=\"conn\">\u2026</p>\n</div>\n<script src=\"teacher.js\"></script>\n</body></html>\n",
  "student.js": "const $ = id => document.getElementById(id);\nconst shotMode = new URLSearchParams(location.search).get('shot');\nlet code, token, state = null, picked = null;\nconst show = id => { for (const s of ['join','wait','play','feedback','done']) $(s).classList.toggle('hidden', s !== id); };\nconst api = (p, b) => fetch(p, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) }).then(r => r.json());\n\nfunction saveSession() { try { localStorage.setItem('quran_online_session', JSON.stringify({ code, token })); } catch (e) {} }\nfunction loadSession() { try { return JSON.parse(localStorage.getItem('quran_online_session') || 'null'); } catch (e) { return null; } }\nfunction clearSession() { try { localStorage.removeItem('quran_online_session'); } catch (e) {} }\n\n$('joinBtn').onclick = async () => {\n  const r = await api('/api/join', { code: $('code').value.trim(), name: $('name').value.trim() });\n  if (r.error) {\n    $('jerr').textContent = r.error === 'room_not_found' ? '\u0627\u0644\u0643\u0648\u062f \u063a\u064a\u0631 \u0635\u062d\u064a\u062d' : r.error === 'already_started' ? '\u0627\u0644\u062a\u062d\u062f\u064a \u0628\u062f\u0623\u060c \u062a\u0623\u062e\u0631\u062a' : r.error === 'too_many_tries' ? '\u0645\u062d\u0627\u0648\u0644\u0627\u062a \u0643\u062b\u064a\u0631\u0629\u060c \u0627\u0646\u062a\u0638\u0631 \u0642\u0644\u064a\u0644\u064b\u0627' : '\u0627\u0643\u062a\u0628 \u0627\u0633\u0645\u0643';\n    $('jerr').classList.remove('hidden'); return;\n  }\n  $('jerr').classList.add('hidden');\n  code = r.code; token = r.token; saveSession(); connect();\n};\n\nasync function tryResume() {\n  const s = loadSession();\n  if (!s) return false;\n  const r = await api('/api/resume', s);\n  if (r.error) { clearSession(); return false; }\n  code = s.code; token = s.token; return true;\n}\n\nfunction connect() {\n  if (shotMode) { fetch(`/api/state?code=${code}&token=${token}`).then(r => r.json()).then(ns => { state = ns; render(); }); return; }\n  const es = new EventSource(`/api/events?code=${code}&token=${token}`);\n  es.onmessage = e => {\n    const ns = JSON.parse(e.data);\n    if (ns.status === 'question' && (!state || state.qIndex !== ns.qIndex || state.status !== 'question')) picked = null;\n    state = ns; render();\n  };\n  es.onerror = () => { $('conn').textContent = '\u0627\u0646\u0642\u0637\u0639 \u0627\u0644\u0627\u062a\u0635\u0627\u0644\u060c \u0625\u0639\u0627\u062f\u0629\u2026'; };\n}\n\nfunction render() {\n  $('conn').textContent = '\u0645\u062a\u0635\u0644';\n  const me = state.me;\n  if (state.status === 'lobby') {\n    show('wait');\n    $('mycode').textContent = state.code;\n    $('plist').innerHTML = (state.playerNames || []).map(n => `<span class=\"pill\">${esc(n)}</span>`).join('');\n  } else if (state.status === 'question') {\n    show('play');\n    $('qprog').textContent = `\u0627\u0644\u0633\u0624\u0627\u0644 ${state.qIndex + 1} \u0645\u0646 ${state.total}`;\n    $('qprompt').textContent = state.question.prompt + ' \u2026\u061f';\n    $('opts').innerHTML = '';\n    state.question.options.forEach((o, i) => {\n      const b = document.createElement('button');\n      b.className = 'opt' + (picked === i ? ' picked' : '');\n      b.textContent = o;\n      b.disabled = picked !== null;\n      b.onclick = async () => {\n        picked = i;\n        const r = await api('/api/answer', { code, token, choice: i });\n        if (r.error) { picked = null; $('waitOthers').textContent = '\u062d\u0627\u0648\u0644 \u0645\u0631\u0629 \u0623\u062e\u0631\u0649'; $('waitOthers').classList.remove('hidden'); return; }\n        render();\n      };\n      $('opts').appendChild(b);\n    });\n    $('waitOthers').classList.toggle('hidden', picked === null && !(me && me.answered));\n    if (me && me.answered && picked === null) $('waitOthers').textContent = '\u0633\u062c\u0651\u0644\u0646\u0627 \u0625\u062c\u0627\u0628\u062a\u0643\u060c \u0627\u0646\u062a\u0638\u0631 \u0627\u0644\u0623\u0633\u062a\u0627\u0630\u2026';\n  } else if (state.status === 'reveal') {\n    show('feedback');\n    const correct = state.question.options[state.correctIndex];\n    const answeredQ = me && me.answered === true;\n    const iAmRight = me && me.lastCorrect === true;\n    $('fbline').textContent = !answeredQ ? '\u0644\u0645 \u062a\u062c\u0628 \u0639\u0644\u0649 \u0647\u0630\u0627 \u0627\u0644\u0633\u0624\u0627\u0644' : iAmRight ? '\u2713 \u0625\u062c\u0627\u0628\u0629 \u0635\u062d\u064a\u062d\u0629! +10' : '\u2717 \u0625\u062c\u0627\u0628\u0629 \u062e\u0627\u0637\u0626\u0629';\n    $('fbline').style.color = !answeredQ ? '#cbb37a' : iAmRight ? '#7bd88f' : '#ff8a8a';\n    $('fbox').textContent = '\u2705 \u0627\u0644\u0635\u0648\u0627\u0628: ' + correct;\n  } else if (state.status === 'done') {\n    show('done');\n    $('myscore').textContent = `\u0646\u062a\u064a\u062c\u062a\u0643: ${me ? me.score : 0} \u0646\u0642\u0637\u0629 \u2014 \u062a\u0631\u062a\u064a\u0628\u0643 ${me && me.rank ? me.rank : '-'} \u0645\u0646 ${state.playerCount}`;\n  }\n}\nfunction esc(s) { return s.replace(/[<>&\"]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '\"': '&quot;' }[c])); }\n\n(async () => {\n  const dq = new URLSearchParams(location.search);\n  if (dq.get('code') && dq.get('ptoken')) {  // direct resume link\n    code = dq.get('code'); token = dq.get('ptoken'); connect(); return;\n  }\n  if (dq.get('code') && dq.get('name')) {   // demo/deep-link\n    $('code').value = dq.get('code'); $('name').value = dq.get('name');\n    $('joinBtn').click(); return;\n  }\n  if (await tryResume()) connect();\n})();\n",
  "teacher.js": "const $ = id => document.getElementById(id);\nconst qs = new URLSearchParams(location.search);\nlet code = qs.get('code'), token = qs.get('token'), state = null;\nconst show = id => { for (const s of ['setup','lobby','game','done']) $(s).classList.toggle('hidden', s !== id); };\nconst api = (p, b) => fetch(p, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) }).then(r => r.json());\n\n$('createBtn').onclick = async () => {\n  const r = await api('/api/create', { count: +$('count').value, timerSec: +$('timerSec').value });\n  code = r.code; token = r.teacherToken;\n  history.replaceState(null, '', `teacher.html?code=${code}&token=${token}`);\n  connect();\n};\n\nconst shotMode = qs.get('shot');\nfunction connect() {\n  if (shotMode) { fetch(`/api/state?code=${code}&token=${token}`).then(r=>r.json()).then(s=>{state=s;render();}); return; }\n  const es = new EventSource(`/api/events?code=${code}&token=${token}`);\n  es.onmessage = e => { state = JSON.parse(e.data); render(); };\n  es.onerror = () => { $('conn').textContent = '\u0627\u0646\u0642\u0637\u0639 \u0627\u0644\u0627\u062a\u0635\u0627\u0644\u060c \u0625\u0639\u0627\u062f\u0629\u2026'; };\n}\n\nfunction render() {\n  $('conn').textContent = '\u0645\u062a\u0635\u0644';\n  if (state.status === 'lobby') {\n    show('lobby');\n    $('codeBox').textContent = state.code;\n    $('pcount').textContent = state.players.length;\n    $('plist').innerHTML = state.players.map(p => `<span class=\"pill\">${esc(p.name)}</span>`).join('') || '<p class=\"muted\">\u0644\u0627 \u0623\u062d\u062f \u0628\u0639\u062f\u2026</p>';\n    $('startBtn').disabled = state.players.length < 1;\n  } else if (state.status === 'question' || state.status === 'reveal') {\n    show('game');\n    $('qprog').textContent = `\u0627\u0644\u0633\u0624\u0627\u0644 ${state.qIndex + 1} \u0645\u0646 ${state.total} \u2014 \u0633\u0648\u0631\u0629 ${state.question.surahName}`;\n    $('qprompt').textContent = state.question.prompt + ' \u2026\u061f';\n    const answered = state.players.filter(p => p.answered).length;\n    $('tally').textContent = state.status === 'question' ? `\u0623\u062c\u0627\u0628 ${answered} \u0645\u0646 ${state.players.length}` : '';\n    const rev = state.status === 'reveal';\n    $('revealBox').classList.toggle('hidden', !rev);\n    $('revealBtn').classList.toggle('hidden', rev);\n    $('nextBtn').classList.toggle('hidden', !rev);\n    $('nextBtn').textContent = state.qIndex + 1 >= state.total ? '\u0627\u0644\u0646\u062a\u0627\u0626\u062c \u0627\u0644\u0646\u0647\u0627\u0626\u064a\u0629' : '\u0627\u0644\u0633\u0624\u0627\u0644 \u0627\u0644\u062a\u0627\u0644\u064a';\n    if (rev) {\n      $('correctBox').textContent = '\u2705 ' + state.question.options[state.correctIndex];\n      $('perPlayer').innerHTML = state.players.map(p =>\n        `<span class=\"pill\" style=\"border-color:${p.lastCorrect ? '#2ea043' : '#c92a2a'}\">${p.lastCorrect ? '\u2713' : '\u2717'} ${esc(p.name)} (${p.score})</span>`).join('');\n    }\n  } else if (state.status === 'done') {\n    show('done');\n    const sorted = [...state.players].sort((a, b) => b.score - a.score);\n    $('resultsBody').innerHTML = sorted.map((p, i) =>\n      `<tr><td>${i + 1}</td><td>${esc(p.name)}</td><td>${p.score}</td></tr>`).join('');\n  }\n}\n$('startBtn').onclick = () => api('/api/start', { code, teacherToken: token });\n$('revealBtn').onclick = () => api('/api/reveal', { code, teacherToken: token });\n$('nextBtn').onclick = () => api('/api/next', { code, teacherToken: token });\nfunction esc(s) { return s.replace(/[<>&\"]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '\"': '&quot;' }[c])); }\nif (code && token) connect();\n",
  "style.css": "* { box-sizing: border-box; margin: 0; padding: 0; }\nbody {\n  font-family: 'IBM Plex Sans Arabic', system-ui, sans-serif;\n  background: linear-gradient(160deg, #1a1207 0%, #2b1d08 50%, #1a1207 100%);\n  color: #f5ead2; min-height: 100vh; direction: rtl; padding: 16px;\n}\n.card { max-width: 480px; margin: 0 auto; background: rgba(255,255,255,.05); border: 1px solid rgba(212,160,32,.35); border-radius: 18px; padding: 22px; }\nh1 { font-size: 1.35rem; color: #e9b949; text-align: center; margin-bottom: 6px; }\n.sub { text-align: center; color: #cbb37a; font-size: .85rem; margin-bottom: 18px; }\nlabel { display: block; font-size: .85rem; color: #cbb37a; margin: 12px 0 4px; }\ninput, select { width: 100%; padding: 12px; border-radius: 12px; border: 1px solid rgba(212,160,32,.4); background: rgba(0,0,0,.35); color: #f5ead2; font-size: 1.05rem; font-family: inherit; text-align: center; }\nbutton { width: 100%; padding: 13px; margin-top: 14px; border: none; border-radius: 12px; background: linear-gradient(135deg,#e9b949,#c98f1b); color: #241a05; font-size: 1.05rem; font-weight: 700; font-family: inherit; cursor: pointer; }\nbutton:disabled { opacity: .4; }\n.code-big { font-size: 3rem; font-weight: 700; letter-spacing: .35em; text-align: center; color: #e9b949; background: rgba(0,0,0,.4); border: 2px dashed rgba(212,160,32,.55); border-radius: 16px; padding: 14px 10px 14px 24px; margin: 12px 0; }\n.pill { display: inline-block; background: rgba(233,185,73,.15); border: 1px solid rgba(212,160,32,.4); color: #f0d493; border-radius: 999px; padding: 4px 14px; font-size: .85rem; margin: 3px; }\n.qbox { background: rgba(0,0,0,.35); border: 1px solid rgba(212,160,32,.3); border-radius: 14px; padding: 18px; margin: 14px 0; font-family: 'Amiri Quran', serif; font-size: 1.35rem; line-height: 2.1; text-align: center; }\n.opt { display: block; width: 100%; text-align: center; background: rgba(255,255,255,.06); border: 1px solid rgba(212,160,32,.3); color: #f5ead2; border-radius: 12px; padding: 13px; margin: 8px 0; font-family: 'Amiri Quran', serif; font-size: 1.15rem; line-height: 1.9; cursor: pointer; }\n.opt:hover { background: rgba(233,185,73,.18); }\n.opt.correct { background: rgba(46,160,67,.35); border-color: #2ea043; }\n.opt.wrong { background: rgba(201,42,42,.3); border-color: #c92a2a; }\n.opt:disabled { cursor: default; }\n.opt.picked { border-color: #e9b949; border-width: 2px; }\ntable { width: 100%; border-collapse: collapse; margin-top: 10px; }\nth, td { padding: 9px 6px; text-align: center; border-bottom: 1px solid rgba(212,160,32,.2); font-size: .95rem; }\nth { color: #e9b949; }\n.muted { color: #a08c5a; font-size: .8rem; text-align: center; margin-top: 12px; }\n.status-line { text-align: center; margin: 10px 0; color: #f0d493; }\n.hidden { display: none; }\n.progress { text-align: center; color: #cbb37a; font-size: .85rem; margin-top: 8px; }\n"
};
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json' };

const server = http.createServer(async (req, res) => {
  const u = new URL(req.url, 'http://x');
  const ip = req.socket.remoteAddress || 'x';
  const json = (obj, code = 200) => { res.writeHead(code, { 'content-type': 'application/json; charset=utf-8' }); res.end(JSON.stringify(obj)); };
  const roomOf = code => rooms.get(String(code || ''));

  if (u.pathname === '/api/events') {
    const room = roomOf(u.searchParams.get('code'));
    if (!room) return json({ error: 'room_not_found' }, 404);
    const viewer = viewFor(room, u.searchParams.get('token'));
    if (!viewer) return json({ error: 'forbidden' }, 403);
    touch(room);
    res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache', 'connection': 'keep-alive' });
    res.write('retry: 1000\n\n');
    const l = { res, viewer };
    room.listeners.add(l);
    res.write('data: ' + JSON.stringify(stateFor(room, viewer)) + '\n\n');
    req.on('close', () => room.listeners.delete(l));
    return;
  }

  if (u.pathname === '/api/state') {
    const room = roomOf(u.searchParams.get('code'));
    if (!room) return json({ error: 'room_not_found' }, 404);
    const viewer = viewFor(room, u.searchParams.get('token'));
    if (!viewer) return json({ error: 'forbidden' }, 403);
    touch(room);
    return json(stateFor(room, viewer));
  }

  if (req.method === 'POST' && u.pathname === '/api/create') {
    if (rooms.size >= MAX_ROOMS) return json({ error: 'busy' }, 503);
    const b = await readBody(req);
    const count = Math.min(Math.max(parseInt(b.count) || 5, 1), 20);
    const timerSec = Math.min(Math.max(parseInt(b.timerSec) || 0, 0), 120);
    const code = makeCode();
    rooms.set(code, { code, teacherToken: rid(12), status: 'lobby', qIndex: 0, timerSec,
      questions: genQuestions(count), players: new Map(), listeners: new Set(), lastActivity: Date.now() });
    const room = rooms.get(code);
    return json({ code, teacherToken: room.teacherToken });
  }

  if (req.method === 'POST' && u.pathname === '/api/join') {
    const b = await readBody(req);
    const now = Date.now();
    let f = joinFails.get(ip);
    if (!f || now > f.resetAt) { f = { count: 0, resetAt: now + JOIN_FAIL_WINDOW_MS }; joinFails.set(ip, f); }
    const room = roomOf(b.code);
    if (!room) {  // limit only unknown-code guessing; valid-code joins never blocked
      if (f.count >= JOIN_FAIL_LIMIT) return json({ error: 'too_many_tries', retryAfterSec: Math.ceil((f.resetAt - now) / 1000) }, 429);
      f.count++; return json({ error: 'room_not_found' }, 404);
    }
    if (room.status !== 'lobby') return json({ error: 'already_started' }, 409);
    const name = String(b.name || '').trim().slice(0, 20);
    if (!name) return json({ error: 'name_required' }, 400);
    const id = rid(8), token = rid(12);
    room.players.set(id, { id, token, name, score: 0, answers: {}, lastCorrect: null });
    touch(room); push(room);
    return json({ playerId: id, token, code: room.code });
  }

  // reconnect with the unguessable per-player token (stored on the student's device)
  if (req.method === 'POST' && u.pathname === '/api/resume') {
    const b = await readBody(req);
    const room = roomOf(b.code);
    if (!room) return json({ error: 'room_not_found' }, 404);
    const viewer = viewFor(room, b.token);
    if (!viewer || viewer.role !== 'player') return json({ error: 'forbidden' }, 403);
    touch(room);
    return json({ playerId: viewer.player.id, name: viewer.player.name, code: room.code });
  }

  const teacherActs = {
    '/api/start': (room) => { if (room.status !== 'lobby') return 'bad_state'; if (room.players.size < 1) return 'no_players'; room.status = 'question'; room.qIndex = 0; },
    '/api/reveal': (room) => {
      if (room.status !== 'question') return 'bad_state';
      const q = room.questions[room.qIndex];
      for (const p of room.players.values()) {
        const a = p.answers[room.qIndex];
        p.lastCorrect = a !== undefined && a === q.correctIndex;
        if (p.lastCorrect) p.score += 10;
      }
      room.status = 'reveal';
    },
    '/api/next': (room) => {
      if (room.status !== 'reveal') return 'bad_state';
      for (const p of room.players.values()) p.lastCorrect = null;
      if (room.qIndex + 1 >= room.questions.length) room.status = 'done';
      else { room.qIndex++; room.status = 'question'; }
    },
  };
  if (req.method === 'POST' && teacherActs[u.pathname]) {
    const b = await readBody(req);
    const room = roomOf(b.code);
    if (!room) return json({ error: 'room_not_found' }, 404);
    if (b.teacherToken !== room.teacherToken) return json({ error: 'forbidden' }, 403);
    const err = teacherActs[u.pathname](room);
    if (err) return json({ error: err }, 409);
    touch(room); push(room);
    return json({ ok: true, status: room.status });
  }

  if (req.method === 'POST' && u.pathname === '/api/answer') {
    const b = await readBody(req);
    const room = roomOf(b.code);
    if (!room) return json({ error: 'room_not_found' }, 404);
    if (room.status !== 'question') return json({ error: 'not_answering' }, 409);
    const p = [...room.players.values()].find(p => p.token === b.token);
    if (!p) return json({ error: 'forbidden' }, 403);
    if (p.answers[room.qIndex] !== undefined) return json({ error: 'already_answered' }, 409);
    const choice = parseInt(b.choice);
    if (!(choice >= 0 && choice < 4)) return json({ error: 'bad_choice' }, 400);
    p.answers[room.qIndex] = choice;
    p.lastCorrect = null;
    touch(room); push(room);
    return json({ ok: true });
  }

  const name = u.pathname === '/' ? 'student.html' : u.pathname.replace(/^\/+/, '');
  const data = FILES[name];
  if (data === undefined) { res.writeHead(404); return res.end('not found'); }
  res.writeHead(200, { 'content-type': MIME[path.extname(name)] || 'application/octet-stream' });
  res.end(data);
});

server.listen(PORT, () => console.log('listening on', PORT));
