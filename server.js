// التحدي القرآني أونلاين — v6: لاعبون فقط (بلا أستاذ)، إجابة بالدور، وانتقال تلقائي بين الأسئلة.
// خادم node بلا اعتماديات. البنية والتحصينات مبنية على النموذج v2.
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { makeQuestions, DCATS, DIFF } = require('./engine');

const PORT = process.env.PORT || 8317;
const VERSION = 'v6';
const INTRO_MS = parseInt(process.env.INTRO_MS) || 2200;               // شاشة «دور فلان» قبل كل سؤال
const REVEAL_MS = parseInt(process.env.REVEAL_MS) || 4500;                    // مدة عرض الإجابة قبل الانتقال التلقائي
const ROOM_IDLE_MS = 2 * 60 * 60 * 1000;   // تنتهي الغرفة بعد ساعتين بلا نشاط
const MAX_ROOMS = 200;
const JOIN_FAIL_LIMIT = 8, JOIN_FAIL_WINDOW_MS = 10 * 60 * 1000;
const BASE_POINTS = 10, MAX_BONUS = 5;

const rooms = new Map();
const joinFails = new Map();

function rid(n = 16) { return crypto.randomBytes(n).toString('hex'); }
function makeCode() { let c; do { c = String(1000 + Math.floor(Math.random() * 9000)); } while (rooms.has(c)); return c; }
const CAT_KEYS = Object.keys(DCATS);

function cleanSettings(b) {
  let cats = Array.isArray(b.cats) ? b.cats.filter(c => CAT_KEYS.includes(c)) : [];
  if (!cats.length) cats = CAT_KEYS.slice();
  const dm = DIFF[b.dm] ? b.dm : 'mid';
  const count = Math.max(3, Math.min(30, parseInt(b.count) || 10));
  const timerSec = Math.max(0, Math.min(300, parseInt(b.timerSec) || 0));
  let hizbs = Array.isArray(b.hizbs) ? [...new Set(b.hizbs.map(Number).filter(h => h >= 1 && h <= 60))] : [];
  return { cats, dm, count, timerSec, hizbs };
}

// وجهة النظر: لاعب فقط (الذي أنشأ الغرفة هو المضيف ويلعب أيضًا)
function viewFor(room, token) {
  const p = token && [...room.players.values()].find(p => p.token === token);
  return p ? { role: 'player', player: p } : null;
}

// ما يُرسل عن السؤال الحالي — بلا كشف للإجابة قبل «أظهر الإجابة»
function questionView(room, revealed) {
  const q = room.questions[room.qIndex];
  if (!q) return null;
  const base = { kind: q.kind, catLabel: q.catLabel, prompt: q.prompt, text: q.text || '' };
  if (q.kind === 'err') {
    base.words = q.words; base.locate = q.locate;
    if (revealed) { base.bad = q.bad; base.fix = q.fix; base.answer = q.answer; base.options = q.options; }
  } else {
    base.options = q.options;
    if (revealed) { base.correctIndex = q.correctIndex; base.answer = q.answer; }
  }
  if (revealed) base.info = q.info || '';
  return base;
}

function resultsTable(room) {
  return [...room.players.values()].map(p => ({
    name: p.name, score: p.score, ok: p.ok, n: p.n,
    cats: Object.fromEntries(Object.entries(p.cats).map(([k, v]) => [k, v.ok + '/' + v.n])),
  })).sort((a, b) => b.score - a.score || b.ok - a.ok);
}

function stateFor(room, viewer) {
  const q = room.questions[room.qIndex];
  const revealed = room.status === 'reveal' || room.status === 'done';
  const me = viewer.player;
  const base = {
    code: room.code, status: room.status, qIndex: room.qIndex, total: room.questions.length,
    timerSec: room.settings.timerSec, playerCount: room.players.size,
    settings: { cats: room.settings.cats, dm: room.settings.dm, count: room.settings.count, hizbs: room.settings.hizbs },
    question: (room.status === 'question' || room.status === 'reveal') && q ? questionView(room, revealed) : null,
    catNames: DCATS, diffNames: DIFF,
    now: Date.now(), isHost: me.id === room.hostId,
  };
  base.hostName = (room.players.get(room.hostId) || {}).name || '';
  if (room.status === 'intro') {
    const tp = room.turnId ? room.players.get(room.turnId) : null;
    base.turnName = tp ? tp.name : null; base.introEndsAt = room.introEndsAt;
    const tq = q; base.introCat = tq ? tq.catLabel : '';
  }
  if ((room.status === 'question' || room.status === 'reveal') && q) {
    base.qStartAt = room.qStartAt;
    const tp = room.turnId ? room.players.get(room.turnId) : null;
    base.turnName = tp ? tp.name : null;
    if (room.status === 'reveal') {
      base.revealEndsAt = room.revealEndsAt; base.revealMs = REVEAL_MS;
      base.pick = room.lastPick === undefined ? null : room.lastPick;
    }
  }
  base.players = [...room.players.values()].map(p => ({
    name: p.name, score: p.score, ok: p.ok, n: p.n, isHost: p.id === room.hostId, isMe: p.id === me.id,
    answered: q ? p.answers[room.qIndex] !== undefined : false, lastCorrect: p.lastCorrect, lastGain: p.lastGain || 0,
    isTurn: p.id === room.turnId,
  }));
  const myAns = q ? me.answers[room.qIndex] : undefined;
  base.me = {
    name: me.name, score: me.score, ok: me.ok, n: me.n,
    answered: myAns !== undefined, lastCorrect: me.lastCorrect, lastGain: me.lastGain || 0,
    isTurn: me.id === room.turnId,
    errStep: q && q.kind === 'err' && room.status === 'question'
      ? (myAns !== undefined ? 'done' : (me.errPartial && me.errPartial.qIndex === room.qIndex ? 'fix' : 'locate')) : null,
  };
  if (q && q.kind === 'err' && room.status === 'question' && !q.locate && me.errPartial && me.errPartial.qIndex === room.qIndex && myAns === undefined) {
    base.errFixOptions = q.options;
  }
  if (room.status === 'done') {
    base.results = resultsTable(room);
    const sorted = [...room.players.values()].sort((a, b) => b.score - a.score || b.ok - a.ok);
    base.me.rank = sorted.findIndex(p => p.id === me.id) + 1;
    base.me.cats = Object.fromEntries(Object.entries(me.cats).map(([k, v]) => [k, v.ok + '/' + v.n]));
  }
  return base;
}

function push(room) {
  for (const l of room.listeners) { try { l.res.write('data: ' + JSON.stringify(stateFor(room, l.viewer)) + '\n\n'); } catch (e) {} }
}
function touch(room) { room.lastActivity = Date.now(); }

function clearQTimer(room) { if (room.qTimer) { clearTimeout(room.qTimer); room.qTimer = null; } }
function clearNTimer(room) { if (room.nTimer) { clearTimeout(room.nTimer); room.nTimer = null; } }
function armQTimer(room) {
  clearQTimer(room);
  if (room.settings.timerSec > 0 && room.status === 'question') {
    room.qTimer = setTimeout(() => { if (room.status === 'question') toReveal(room, undefined); }, room.settings.timerSec * 1000);
    room.qTimer.unref();
  }
}
// كشف الإجابة ثم الانتقال التلقائي للسؤال التالي بلا ضغط من أحد
function toReveal(room, pick) {
  clearQTimer(room); clearNTimer(room);
  room.status = 'reveal'; room.lastPick = pick;
  room.revealEndsAt = Date.now() + REVEAL_MS;
  push(room);
  room.nTimer = setTimeout(() => advance(room), REVEAL_MS);
  room.nTimer.unref();
}
function advance(room) {
  clearNTimer(room);
  if (room.status !== 'reveal') return;
  room.qIndex++;
  if (room.qIndex >= room.questions.length || !room.players.size) { room.status = 'done'; clearQTimer(room); }
  else openQuestion(room);
  push(room);
}

// الإجابة بالدور: لكل سؤال لاعب واحد يجيب، والدور يدور بين الموجودين
function pickTurn(room) {
  room.turnOrder = room.turnOrder.filter(id => room.players.has(id));
  if (!room.turnOrder.length) { room.turnId = null; return; }
  room.turnPtr = room.turnPtr % room.turnOrder.length;
  room.turnId = room.turnOrder[room.turnPtr];
  room.turnPtr = (room.turnPtr + 1) % room.turnOrder.length;
}
function openQuestion(room) {
  pickTurn(room);
  room.status = 'intro';
  room.introEndsAt = Date.now() + INTRO_MS;
  clearNTimer(room);
  room.nTimer = setTimeout(() => {
    if (room.status !== 'intro') return;
    room.status = 'question'; room.qStartAt = Date.now(); armQTimer(room); push(room);
  }, INTRO_MS);
  room.nTimer.unref();
}

function grade(room, player, payload) {
  const q = room.questions[room.qIndex];
  if (!q || room.status !== 'question') return { error: 'not_open' };
  if (player.answers[room.qIndex] !== undefined) return { error: 'already_answered' };
  if (room.turnId && player.id !== room.turnId) return { error: 'not_your_turn' };
  let ok = false;
  if (q.kind === 'err') {
    // خطوتان: تحديد الكلمة ثم اختيار التصحيح (إلا في السهل: تحديد فقط)
    const part = player.errPartial && player.errPartial.qIndex === room.qIndex ? player.errPartial : null;
    if (!part) {
      if (typeof payload.word !== 'number' || payload.word < 0 || payload.word >= q.words.length) return { error: 'bad_choice' };
      if (q.locate) { ok = payload.word === q.bad; }
      else { player.errPartial = { qIndex: room.qIndex, word: payload.word }; return { step: 'fix', options: q.options }; }
    } else {
      if (typeof payload.fix !== 'number' || payload.fix < 0 || payload.fix >= q.options.length) return { error: 'bad_choice' };
      ok = part.word === q.bad && q.options[payload.fix] === q.fix;
      player.errPartial = null;
    }
  } else {
    if (typeof payload.choice !== 'number' || payload.choice < 0 || payload.choice >= q.options.length) return { error: 'bad_choice' };
    ok = payload.choice === q.correctIndex;
  }
  let gain = 0;
  if (ok) {
    const bonus = room.settings.timerSec > 0 && room.qStartAt
      ? Math.round(MAX_BONUS * Math.max(0, room.qStartAt + room.settings.timerSec * 1000 - Date.now()) / (room.settings.timerSec * 1000)) : 0;
    gain = BASE_POINTS + bonus;
    player.score += gain; player.ok++;
  }
  player.n++;
  const c = player.cats[q.cat] = player.cats[q.cat] || { ok: 0, n: 0 };
  c.n++; if (ok) c.ok++;
  player.answers[room.qIndex] = true;
  player.lastCorrect = ok; player.lastGain = gain;
  return { ok, gain, pick: q.kind === 'mcq' ? payload.choice : undefined };
}

setInterval(() => {
  const now = Date.now();
  for (const [code, room] of rooms) if (now - room.lastActivity > ROOM_IDLE_MS) {
    clearQTimer(room); clearNTimer(room);
    for (const l of room.listeners) { try { l.res.end(); } catch (e) {} }
    rooms.delete(code);
  }
}, 60 * 1000).unref();

function readBody(req) { return new Promise(r => { let b = ''; req.on('data', c => { b += c; if (b.length > 1e5) req.destroy(); }); req.on('end', () => { try { r(JSON.parse(b || '{}')); } catch (e) { r({}); } }); }); }

const PUB = __dirname;
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json' };

const server = http.createServer(async (req, res) => {
  const u = new URL(req.url, 'http://x');
  const ip = req.socket.remoteAddress || 'x';
  const json = (obj, code = 200) => { res.writeHead(code, { 'content-type': 'application/json; charset=utf-8' }); res.end(JSON.stringify(obj)); };
  const roomOf = code => rooms.get(String(code || ''));

  if (u.pathname === '/api/health') return json({ ok: true, version: VERSION });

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

  if (req.method === 'POST' && u.pathname.startsWith('/api/')) {
    const b = await readBody(req);
    const action = u.pathname.slice(5);

    if (action === 'create') {
      if (rooms.size >= MAX_ROOMS) return json({ error: 'busy' }, 503);
      const name = String(b.name || '').trim().slice(0, 20);
      if (!name) return json({ error: 'name_required' }, 400);
      const settings = cleanSettings(b);
      const code = makeCode();
      const room = {
        code, hostId: null, players: new Map(), listeners: new Set(),
        settings, questions: [], qIndex: 0, status: 'lobby',
        lastActivity: Date.now(), qStartAt: 0, qTimer: null, nTimer: null, revealEndsAt: 0, lastPick: undefined,
        turnOrder: [], turnPtr: 0, turnId: null,
      };
      const p = { id: rid(8), token: rid(), name, score: 0, ok: 0, n: 0, cats: {}, answers: {}, lastCorrect: null, lastGain: 0, errPartial: null };
      room.players.set(p.id, p); room.hostId = p.id;
      rooms.set(code, room);
      return json({ code, token: p.token });
    }

    if (action === 'join') {
      const now = Date.now();
      const jf = joinFails.get(ip);
      if (jf && jf.resetAt > now && jf.count >= JOIN_FAIL_LIMIT) return json({ error: 'too_many_tries' }, 429);
      const room = roomOf(b.code);
      const name = String(b.name || '').trim().slice(0, 20);
      const fail = () => {
        const f = joinFails.get(ip) || { count: 0, resetAt: now + JOIN_FAIL_WINDOW_MS };
        if (f.resetAt <= now) { f.count = 0; f.resetAt = now + JOIN_FAIL_WINDOW_MS; }
        f.count++; joinFails.set(ip, f);
      };
      if (!room) { fail(); return json({ error: 'room_not_found' }, 404); }
      if (room.status !== 'lobby') return json({ error: 'already_started' }, 409);
      if (!name) return json({ error: 'name_required' }, 400);
      if (room.players.size >= 60) return json({ error: 'full' }, 409);
      const p = { id: rid(8), token: rid(), name, score: 0, ok: 0, n: 0, cats: {}, answers: {}, lastCorrect: null, lastGain: 0, errPartial: null };
      room.players.set(p.id, p);
      touch(room); push(room);
      return json({ code: room.code, token: p.token });
    }

    if (action === 'resume') {
      const room = roomOf(b.code);
      if (!room) return json({ error: 'room_not_found' }, 404);
      const viewer = viewFor(room, b.token);
      if (!viewer) return json({ error: 'forbidden' }, 403);
      touch(room);
      return json({ ok: true, role: viewer.role });
    }

    const room = roomOf(b.code);
    if (!room) return json({ error: 'room_not_found' }, 404);
    touch(room);

    // أوامر المضيف (اللاعب الذي أنشأ الغرفة)
    if (action === 'start' || action === 'end') {
      const host = room.players.get(room.hostId);
      if (!host || b.token !== host.token) return json({ error: 'forbidden' }, 403);
      if (action === 'start') {
        if (room.status !== 'lobby') return json({ error: 'already_started' }, 409);
        const qs = makeQuestions(room.settings);
        if (!qs.length) return json({ error: 'no_questions' }, 422);
        for (const q of qs) if (q.kind === 'mcq') q.correctIndex = q.options.map(String).indexOf(String(q.answer));
        room.questions = qs; room.qIndex = 0;
        room.turnOrder = [...room.players.keys()]; room.turnPtr = 0; room.turnId = null;
        openQuestion(room); push(room);
        return json({ ok: true, total: qs.length });
      }
      if (action === 'end') {
        clearQTimer(room); clearNTimer(room); room.status = 'done'; push(room);
        return json({ ok: true });
      }
    }

    // خروج تلميذ من التحدي
    if (action === 'leave') {
      const p = [...room.players.values()].find(p => p.token === b.token);
      if (!p) return json({ error: 'forbidden' }, 403);
      const idx = room.turnOrder.indexOf(p.id);
      const wasTurn = room.turnId === p.id;
      room.players.delete(p.id);
      if (room.hostId === p.id) { const nx = room.players.values().next().value; room.hostId = nx ? nx.id : null; }
      if (!room.players.size) { clearQTimer(room); clearNTimer(room); for (const l of room.listeners) { try { l.res.end(); } catch (e) {} } rooms.delete(room.code); return json({ ok: true }); }
      if (idx >= 0) {
        room.turnOrder.splice(idx, 1);
        if (idx < room.turnPtr) room.turnPtr--;
        // إن كان الخارج صاحب الدور، يمر الدور لمن بعده في نفس السؤال
        if (wasTurn) {
          room.turnId = null;
          if ((room.status === 'question' || room.status === 'intro') && room.players.size) {
            room.turnPtr = room.turnOrder.length ? idx % room.turnOrder.length : 0;
            pickTurn(room);
          }
        }
      }
      push(room);
      return json({ ok: true });
    }

    // إجابة تلميذ
    if (action === 'answer') {
      const p = [...room.players.values()].find(p => p.token === b.token);
      if (!p) return json({ error: 'forbidden' }, 403);
      const r = grade(room, p, b);
      if (r.error) return json({ error: r.error }, 409);
      // بمجرّد أن يجيب صاحب الدور تُكشف الإجابة للجميع ثم ينتقل التحدي تلقائيًا
      if (!r.step && room.status === 'question') toReveal(room, r.pick);
      else push(room);
      return json({ ok: r.ok, gain: r.gain, step: r.step, options: r.options });
    }

    return json({ error: 'unknown_action' }, 404);
  }

  // الملفات الثابتة
  let fp = u.pathname === '/' ? '/play.html' : u.pathname;
  if (fp === '/student.html' || fp === '/teacher.html') fp = '/play.html';
  fp = path.normalize(fp).replace(/^([/\\])+/, '');
  const full = path.join(PUB, fp);
  if (!full.startsWith(PUB) || !fs.existsSync(full) || !fs.statSync(full).isFile()) {
    res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }); res.end('غير موجود'); return;
  }
  res.writeHead(200, { 'content-type': MIME[path.extname(full)] || 'application/octet-stream', 'cache-control': 'no-cache' });
  fs.createReadStream(full).pipe(res);
});

server.listen(PORT, () => console.log('quran-challenge-online ' + VERSION + ' on :' + PORT));
