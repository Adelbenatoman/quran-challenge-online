// محرّك أسئلة التحدي القرآني — منقول بأمانة من تطبيق عادل الأصلي (وضع المبارزة).
// نفس التصنيفات التسعة، نفس منطق التوليد والصعوبة، ونفس النص القرآني الكامل.
// الفرق الوحيد عن الأصل: كل الأسئلة اختيار من متعدد لأن المبارزة في الأصل تعمل هكذا (style="mcq").
const QURAN = require('./quran-data');
const { SURAH_NAMES, HIZB_START, ISL } = require('./isl-data');

const DIFF = { easy: 'سهل', mid: 'متوسط', hard: 'صعب', prog: 'متدرج' };
const DCATS = {
  order: ['ترتيب السور', '📑'], info: ['معلومات السور', '📊'], identify: ['تعرّف على الآية', '🔍'],
  complete: ['إكمال الآيات', '✍️'], similar: ['المتشابهات', '🔎'], error: ['اكتشاف الخطأ', '🎯'],
  sira: ['السيرة النبوية', '🕌'], hadith: ['الأحاديث النبوية', '📜'], sunnah: ['السنن والآداب', '🌿'],
};
const HSRC = ['متفق عليه', 'رواه البخاري', 'رواه مسلم', 'رواه الترمذي'];

// --- أدوات مساعدة (مطابقة للأصل) ---
const norm = s => s.replace(/[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g, '').replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ؤ/g, 'و').replace(/ئ/g, 'ي').replace(/ة/g, 'ه').replace(/[^\u0621-\u064A ]/g, '').replace(/\s+/g, ' ').trim();
const W = t => t.trim().split(/\s+/);
const shuffle = a => [...a].sort(() => Math.random() - .5);
const rint = (a, b) => a + Math.floor(Math.random() * (b - a + 1));
const SN = n => SURAH_NAMES[n - 1];
const kOpt = d => d === 'easy' ? 3 : 4;
const nOpts = kOpt;
const _all = QURAN.flatMap((s, i) => s.ayahs.map((t, j) => ({ t, s: s.n || i + 1, n: j + 1, sn: s.name })));
const allAy = () => _all;
const nxt = (p, i) => { const a = p[i], b = p[i + 1]; return b && b.s === a.s && b.n === a.n + 1 ? b : null; };
const prv = (p, i) => { const a = p[i], b = p[i - 1]; return b && b.s === a.s && b.n === a.n - 1 ? b : null; };
const hizbAt = (s, a) => { let h = 1; for (let i = 0; i < 60; i++) { const [x, y] = HIZB_START[i]; if (x < s || (x === s && y <= a)) h = i + 1; else break; } return h; };
function hizbPool(h, to = h) {
  const a = HIZB_START[h - 1][0] * 1000 + HIZB_START[h - 1][1], b = to < 60 ? HIZB_START[to][0] * 1000 + HIZB_START[to][1] : 1e9, out = [];
  QURAN.forEach((s, i) => { const n = s.n || i + 1; s.ayahs.forEach((t, j) => { const k = n * 1000 + j + 1; if (k >= a && k < b) out.push({ t, sn: s.name, n: j + 1, s: n }); }); });
  return out;
}
function surs(n, k, rad) { const s = new Set([n]); let t = 0; while (s.size < k && t++ < 300) { const v = rad ? n + rint(-rad, rad) : rint(1, 114); if (v >= 1 && v <= 114) s.add(v); } return [...s].map(SN); }
function nums(ans, lo, hi, sp, k) { const s = new Set([ans]); let t = 0; while (s.size < k && t++ < 300) { const v = ans + (Math.random() < .5 ? -1 : 1) * rint(1, sp); if (v >= lo && v <= hi) s.add(v); } for (let v = lo; s.size < k && v <= hi; v++) s.add(v); return [...s]; }
const mq = (prompt, text, ans, o, info) => ({ kind: 'mcq', prompt, text, answer: String(ans), options: shuffle(o.map(String)), info: info || '' });
function take(L, c) { let f = L.filter(i => !c.used.has(i)); if (!f.length) { L.forEach(i => c.used.delete(i)); f = L; } const i = f[Math.random() * f.length | 0]; c.used.add(i); return i; }
function takeQ(L, key, c) { c.u = c.u || {}; const s = c.u[key] = c.u[key] || new Set(); let f = L.filter(x => !s.has(x[0])); if (!f.length) { s.clear(); f = L; } const x = f[rint(0, f.length - 1)]; s.add(x[0]); return x; }
function opts(diff, ans, src) { const n = norm(ans), k = nOpts(diff) - 1; let w = shuffle([...new Set(src)].filter(x => norm(x) !== n)).slice(0, k); if (w.length < k) w = w.concat(shuffle(allAy().map(x => x.t).filter(x => norm(x) !== n && !w.includes(x))).slice(0, k - w.length)); return shuffle([ans, ...w]); }
// في وضع المبارزة بالأصل style="mcq" دائمًا، لذلك mk هنا تُنتج اختيارًا من متعدد في كل الحالات
const mk = (diff, prompt, text, ans, src, info, fo) => ({ kind: 'mcq', prompt, text, answer: ans, options: fo ? shuffle(fo) : opts(diff, ans, src), info });

// --- المولّدات (مطابقة للأصل، مع تمرير الصعوبة صراحة بدل المتغير العام) ---
// ترتيب السور
function gOrder(diff) {
  const k = kOpt(diff), K = { easy: ['next', 'prev'], mid: ['num', 'bynum', 'between'], hard: ['count', 'first', 'num', 'bynum'] }[diff], t = K[rint(0, K.length - 1)], rad = diff === 'hard' ? 4 : diff === 'mid' ? 10 : 0;
  if (t === 'next') { const s = rint(1, 113); return mq(`ما السورة التي تأتي بعد سورة ${SN(s)}؟`, '', SN(s + 1), surs(s + 1, k, 0)); }
  if (t === 'prev') { const s = rint(2, 114); return mq(`ما السورة التي تأتي قبل سورة ${SN(s)}؟`, '', SN(s - 1), surs(s - 1, k, 0)); }
  if (t === 'num') { const s = rint(1, 114); return mq(`ما رقم سورة ${SN(s)} في ترتيب المصحف؟`, '', s, nums(s, 1, 114, diff === 'hard' ? 4 : 15, k)); }
  if (t === 'bynum') { const s = rint(1, 114); return mq(`ما السورة رقم ${s} في ترتيب المصحف؟`, '', SN(s), surs(s, k, rad)); }
  if (t === 'between') { const s = rint(1, 112); return mq(`ما السورة التي تقع بين سورة ${SN(s)} وسورة ${SN(s + 2)}؟`, '', SN(s + 1), surs(s + 1, k, rad)); }
  if (t === 'count') { const a = rint(1, 95), b = a + rint(4, 14); return mq(`كم سورة تقع بين سورة ${SN(a)} وسورة ${SN(b)}؟`, '', b - a - 1, nums(b - a - 1, 1, 30, 3, k)); }
  const a = new Set(); while (a.size < 4) a.add(rint(1, 114)); const l = [...a]; return mq('أي هذه السور تأتي أولًا في ترتيب المصحف؟', '', SN(Math.min(...l)), l.map(SN));
}
// معلومات السور
function gInfo(diff) {
  const k = kOpt(diff), full = QURAN.length >= 114, K = diff === 'easy' ? [full ? 'cnt' : 'juz'] : diff === 'mid' ? ['juz', 'hz'] : [full ? 'cnt' : 'hz', 'hz'], t = K[rint(0, K.length - 1)];
  if (t === 'cnt') { const s = diff === 'easy' ? rint(78, 114) : rint(1, 114), n = QURAN[s - 1].ayahs.length; return mq(`كم عدد آيات سورة ${SN(s)}؟`, '', n, nums(n, 1, 300, diff === 'hard' ? 3 : Math.max(4, Math.round(n / 3)), k)); }
  if (t === 'juz') { const s = rint(1, 114), j = Math.ceil(hizbAt(s, 1) / 2); return mq(`في أي جزء تقع بداية سورة ${SN(s)}؟`, '', j, nums(j, 1, 30, diff === 'easy' ? 8 : 4, k)); }
  const h = rint(1, 60), s = HIZB_START[h - 1][0]; return mq(`ما السورة التي يبدأ منها الحزب ${h}؟`, '', SN(s), surs(s, k, diff === 'hard' ? 5 : 0));
}
// تعرّف على الآية
let _dup = null;
function gIdentify(c, diff) {
  if (!_dup) { _dup = {}; allAy().forEach(a => { const x = norm(a.t); (_dup[x] = _dup[x] || new Set()).add(a.s); }); }
  const wl = a => W(a.t).length, ok = c.idx.filter(i => { const a = c.pool[i], w = wl(a); return w >= 3 && (diff === 'easy' ? w >= 8 : diff === 'hard' ? w <= 7 : true) && (_dup[norm(a.t)] || { size: 1 }).size === 1; });
  if (!ok.length) return null;
  const a = c.pool[take(ok, c)]; return mq('ما اسم السورة التي فيها هذه الآية؟', `﴿ ${a.t} ﴾`, SN(a.s), surs(a.s, diff === 'hard' ? 5 : kOpt(diff), diff === 'hard' ? 7 : 0));
}
// إكمال الآيات
function gComplete(c, diff) {
  const P = c.idx.filter(i => nxt(c.pool, i)), C = c.idx.filter(i => W(c.pool[i].t).length >= 4), next = diff === 'hard' ? !!P.length : !C.length;
  if (next && !P.length) return null;
  const i = take(next ? P : C, c), a = c.pool[i], info = `سورة ${a.sn} — الآية ${a.n}`;
  if (next) return mk(diff, `أكمل الآية التالية من سورة ${a.sn}:`, `﴿ ${a.t} ﴾`, nxt(c.pool, i).t, c.pool.map(x => x.t), info);
  const w = W(a.t), m = Math.ceil(w.length * (diff === 'easy' ? .67 : .5)), k = w.length - m;
  return mk(diff, 'أكمل الناقص من الآية:', `﴿ ${w.slice(0, m).join(' ')} ...... ﴾`, w.slice(m).join(' '), c.pool.filter((x, j) => j !== i && W(x.t).length > k).map(x => W(x.t).slice(-k).join(' ')), info);
}
// المتشابهات
const key3 = a => W(a.t).slice(0, 3).map(norm).join(' ');
let _sim = null;
function gSimilar(c, diff) {
  if (!_sim) { _sim = {}; allAy().forEach(a => { (_sim[key3(a)] = _sim[key3(a)] || []).push(a); }); }
  const ok = c.idx.filter(i => { const a = c.pool[i]; return W(a.t).length > 3 && (_sim[key3(a)] || []).length > 1; });
  for (let t = 0; t < ok.length; t++) {
    const i = take(ok, c), a = c.pool[i], g = _sim[key3(a)], ws = g.map(x => W(x.t).map(norm));
    let L = 3; while (ws.every(x => x.length > L && x[L] === ws[0][L])) L++;
    if (ws.some(x => x.length <= L)) continue;
    const seen = new Set(), rs = g.map(x => W(x.t).slice(L).join(' ')).filter(r => !seen.has(norm(r)) && seen.add(norm(r)));
    if (rs.length < 2) continue;
    const ans = W(a.t).slice(L).join(' '), fo = [ans, ...rs.filter(r => norm(r) !== norm(ans)).slice(0, nOpts(diff) - 1)];
    return mk(diff, `أي تكملة صحيحة لهذه الآية من سورة ${a.sn}؟ (آيات متشابهة)`, `﴿ ${W(a.t).slice(0, L).join(' ')} ...... ﴾`, ans, [], `الآية ${a.n}`, fo);
  }
  return null;
}
// اكتشاف الخطأ
function gError(c, diff) {
  const C = c.idx.filter(i => W(c.pool[i].t).length >= 4); if (!C.length) return null;
  const i = take(C, c), a = c.pool[i], ow = W(a.t), nw = ow.map(norm), cand = ow.map((_, j) => j).filter(j => nw[j].length >= 3), k = cand.length ? cand[Math.random() * cand.length | 0] : 0;
  const wp = [...new Set(allAy().flatMap(x => W(x.t)))].filter(x => norm(x).length >= 3 && !nw.includes(norm(x)));
  if (wp.length < nOpts(diff) + 1) return null;
  const near = wp.filter(x => Math.abs(norm(x).length - nw[k].length) <= 1), src = shuffle(near.length > nOpts(diff) ? near : wp), words = ow.map((w, j) => j === k ? src[0] : w);
  return { kind: 'err', prompt: diff === 'easy' ? 'في هذه الآية كلمة خاطئة، اضغط عليها:' : 'في هذه الآية كلمة خاطئة: حدّدها ثم اختر الصواب.', words, bad: k, fix: ow[k], options: shuffle([ow[k], ...src.slice(1, nOpts(diff))]), locate: diff === 'easy', text: words.join(' '), answer: a.t, info: `سورة ${a.sn} — الآية ${a.n}` };
}
// السيرة والسنن
function gQA(name, c, diff) {
  const L = ISL[name], f = L.filter(x => diff === 'easy' ? x[3] === 1 : diff === 'mid' ? x[3] <= 2 : x[3] >= 2), x = takeQ(f.length ? f : L, name, c), q = mq(x[0], '', x[1], [x[1], ...shuffle(x[2]).slice(0, kOpt(diff) - 1)]); q.plain = true; return q;
}
// الأحاديث
function gHadith(c, diff) {
  const L = ISL.hadith, f = L.filter(x => diff === 'easy' ? x[5] === 1 : diff === 'mid' ? x[5] <= 2 : x[5] >= 2), x = takeQ(f.length ? f : L, 'h', c), k = kOpt(diff) - 1, K = diff === 'easy' ? ['c'] : diff === 'mid' ? ['c', 'l'] : ['c', 'l', 's'];
  let t = K[rint(0, K.length - 1)]; if (t === 's' && !x[3]) t = 'c';
  let q;
  if (t === 'c') q = mq('أكمل الحديث النبوي الشريف:', `قال النبي ﷺ: «${x[0]} ......»`, x[1], [x[1], ...shuffle(x[2]).slice(0, k)]);
  else if (t === 'l') q = mq('ما الأدب أو المعنى الذي يدعو إليه هذا الحديث؟', `«${x[0]} ${x[1]}»`, x[4], [x[4], ...shuffle([...new Set(L.map(y => y[4]))].filter(y => y !== x[4])).slice(0, k)]);
  else q = mq('ما مصدر هذا الحديث؟', `«${x[0]} ${x[1]}»`, x[3], [x[3], ...shuffle(HSRC.filter(y => y !== x[3])).slice(0, k)]);
  q.plain = true; return q;
}

const DGEN = {
  order: (c, d) => gOrder(d), info: (c, d) => gInfo(d), identify: gIdentify, complete: gComplete,
  similar: gSimilar, error: gError, sira: (c, d) => gQA('sira', c, d), sunnah: (c, d) => gQA('sunnah', c, d), hadith: gHadith,
};

// توليد مجموعة أسئلة تحدٍّ — مطابق لـ makeDuelQs في الأصل (تناوب التصنيفات + تدرّج الصعوبة)
function makeQuestions({ cats, dm, count, hizbs }) {
  let pool;
  if (hizbs && hizbs.length) {
    pool = []; [...new Set(hizbs)].filter(h => h >= 1 && h <= 60).forEach(h => pool.push(...hizbPool(h)));
    pool.sort((a, b) => a.s - b.s || a.n - b.n);
  } else pool = allAy();
  const c = { pool, idx: pool.map((_, i) => i), used: new Set() };
  const order = shuffle(cats.slice());
  const out = [];
  for (let i = 0; i < count; i++) {
    const diff = dm === 'prog' ? (i < count / 3 ? 'easy' : i < 2 * count / 3 ? 'mid' : 'hard') : dm;
    let q = null, cc = order[i % order.length], t = 0;
    while (!q && t++ < order.length) { q = DGEN[cc](c, diff); if (!q) cc = order[(order.indexOf(cc) + 1) % order.length]; }
    if (!q) break;
    q.cat = cc; q.catLabel = `${DCATS[cc][1]} ${DCATS[cc][0]} · ${DIFF[diff]}`;
    out.push(q);
  }
  return out;
}

module.exports = { makeQuestions, DCATS, DIFF, norm };
