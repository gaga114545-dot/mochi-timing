// 自動プレイ検証：node tests/autoplay.js
// index.html の中のルール本体をそのまま取り出して使うので、ゲームと検証がずれない
const fs = require('fs'), path = require('path'), assert = require('assert');
const html = fs.readFileSync(process.argv[2] || path.join(__dirname, '..', 'index.html'), 'utf8');
const Rule = new Function(html.match(/<script id="rule">([\s\S]*?)<\/script>/)[1] + ';return Rule;')(), C = Rule.C;
const rng = s => () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const gauss = r => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r());
// player(周期) がタップ時刻の配列を返す
function play(player, r, max = 1000) {
  const g = Rule.create(r), st = {}; let idx = -1;
  while (!g.s.end && g.s.hits < max && g.s.idx < max * 4) {
    const c = g.s.cyc; if (c.idx === idx) { g.advance(c.end); continue; } idx = c.idx;
    for (const x of player({ ...c, r, st }).filter(x => x >= c.t && x < c.end).sort((a, b) => a - b)) { g.tap(x); if (g.s.end) break; }
    if (!g.s.end) g.advance(c.end);
  }
  return g.s;
}
/* 人の代わり。手が抜けてから at 秒後（速いときは抜けている時間の半分）を狙い、sd だけばらつく。skip=見送り率
   trick=変則の手にだまされて、いつもの調子で打ってしまう率。lapse=速い所で集中が切れて、手の上に打ってしまう率（1周期ごと） */
const human = ({ at, sd, skip = 0, trick = 0, lapse = 0 }) => c => {
  const { r, st, T } = c, safe = T * C.safe, aim = Math.min(at, safe * .5), z = gauss(r) * sd, late = st.late || 0; st.late = 0;
  if (r() < skip) return [];
  const a = Math.max(c.t + .01, c.t + aim + z + (r() < trick * 2 ? late : 0)); // 急抜きの次は、いつもの間合いのままだと遅れる
  if (T < .9 && r() < lapse) return [c.enter + .15];
  if (c.kind === 'quick') st.late = c.base - c.end;
  const fooled = c.kind && r() < trick;
  if (!fooled) return [a];
  if (c.kind === 'hold') return [a, c.base + aim + z];
  if (c.kind === 'hold2') return [a, (r() < .5 ? c.base : c.lift) + aim + z];
  if (c.kind === 'feint') return [c.fake + (T - safe) + aim + z]; // 引っ込んだのを本物と思って打つ
  return [a];
};
const mash = ({ t, end, r }) => { const a = []; for (let x = t + r() / 6; x < end; x += 1 / 6 + gauss(r) * .015) a.push(x); return a; };
const blind = ({ t, end, st, r }) => { if (st.n === undefined) { st.n = t + r() * .6; st.p = .9 + r() * .3; } const a = []; while (st.n < end) { if (st.n >= t) a.push(st.n + gauss(r) * .03); st.n += st.p; } return a; };
const P = [['連打', mash], ['画面を見ず一定間隔', blind],
  ['初見', human({ at: .33, sd: .13, skip: .05, trick: .25, lapse: .015 })], ['ふつう', human({ at: .27, sd: .09, skip: .02, trick: .10, lapse: .010 })],
  ['慣れた人', human({ at: .23, sd: .065, trick: .04, lapse: .006 })], ['上手い人', human({ at: .20, sd: .05, trick: .015, lapse: .004 })], ['達人', human({ at: .19, sd: .04, trick: .006, lapse: .002 })]];
const N = 10000, q = (a, p) => a[Math.floor(a.length * p)], pad = x => String(x).padStart(5), mid = {};
console.log('各' + N + '回　回数 下位10%/中央/上位10%　| ランクの割合(%) ' + Rule.RANKS.map(x => x[1]).join(' ') + ' | 糸が出た割合');
for (const [name, p] of P) {
  const r = rng(1), R = []; for (let i = 0; i < N; i++) R.push(play(p, r));
  const h = R.map(s => s.hits).sort((a, b) => a - b); mid[name] = q(h, .5);
  console.log(pad(q(h, .1)) + pad(q(h, .5)) + pad(q(h, .9)) + '　|' + Rule.RANKS.map((_, i) => pad(Math.round(h.filter(n => Rule.rankOf(n) === i).length / N * 100))).join('') + ' |' + pad(Math.round(R.filter(s => s.saved).length / N * 100)) + '%  ' + name);
}
assert.ok(mid['連打'] <= 3 && mid['画面を見ず一定間隔'] < mid['初見'] && mid['初見'] < mid['ふつう'] && mid['ふつう'] < mid['慣れた人'] && mid['慣れた人'] < mid['上手い人'] && mid['上手い人'] < mid['達人']);
// 境目
const e = 1e-6, at = f => { const g = Rule.create(rng(3)); return [g.tap(f(g.s.cyc)), g]; }, kind = f => at(f)[0].kind;
assert.equal(kind(c => c.enter + C.grace - .01), 'hit'); assert.equal(kind(c => c.end + .01), 'hit');
// 糸：かすりは止まる（回数は増えない）、深く当たると終わり、2度目はない、止まった直後の二度打ちは無視
assert.equal(kind(c => c.enter + C.grace + C.graze - .01), 'save'); assert.equal(kind(c => c.end - C.graze + .01), 'save');
assert.equal(kind(c => c.enter + C.grace + C.graze + .01), 'fail'); assert.equal(kind(c => c.end - C.graze - .01), 'fail');
{ const [q1, g] = at(c => c.enter + C.grace + .05); assert.equal(q1.kind, 'save'); assert.equal(g.s.hits, 0); assert.equal(g.s.end, null); assert.equal(g.tap(q1.t + .1), null); g.advance(g.s.cyc.end); assert.equal(g.tap(g.s.cyc.t + .2).kind, 'hit'); assert.equal(g.tap(g.s.cyc.enter + C.grace + .05).kind, 'fail'); assert.equal(g.s.end, '失敗'); assert.equal(g.tap(99), null); assert.equal(g.s.hits, 1); }
// フレームより少し古い時刻のタップは、1つ前の周期として判定する
{ const g = Rule.create(rng(4)), c = g.s.cyc; g.advance(c.end + .01); assert.equal(g.tap(c.end - .1).kind, 'fail'); }
// 見送り続けても終わらない
{ const g = Rule.create(rng(4)); g.advance(600); assert.equal(g.s.end, null); assert.equal(g.s.hits, 0); }
// 周期は1.18秒から0.66秒へ。それより速くならない
assert.equal(Rule.period(1), 1.18); assert.equal(Rule.period(100), .66); assert.equal(Rule.period(5000), .66); for (let n = 2; n < 400; n++) assert.ok(Rule.period(n) <= Rule.period(n - 1) + e && Rule.period(n) >= .66 - e);
// 変則は ためる→フェイント→二段ためる→急抜き の順に出る。続けて出ない。上限なし
const first = {}, open = Object.fromEntries(Rule.KINDS);
for (let i = 0; i < 1500; i++) { const g = Rule.create(rng(i)), seen = []; let last = -9; while (g.s.hits < 400) { const c = g.s.cyc; if (c.kind) { assert.ok(c.n >= open[c.kind]); assert.ok(c.idx - last > 1); last = c.idx; if (!seen.includes(c.kind)) { seen.push(c.kind); (first[c.kind] = first[c.kind] || []).push(c.n); } }
    assert.ok(c.enter > c.t && c.end - c.enter > .15); assert.equal(g.tap(c.fake ? c.fake + .1 : c.t + .15).kind, 'hit'); g.advance(c.end); }
  assert.deepEqual(seen, ['hold', 'feint', 'hold2', 'quick']); assert.equal(g.s.end, null); }
console.log('初めて出る回数　', Object.entries(first).map(([k, a]) => k + ' ' + Math.min(...a) + '〜' + Math.max(...a)).join('　'));
// ランクの境目・感想・自己ベストとの差・ポスト文
{ const S = n => ({ hits: n, off: .02 }), R = Rule.result, m = n => R(S(n), 0, () => 0).mark;
  assert.deepEqual([0, 9, 10, 24, 25, 44, 45, 74, 75, 99, 100, 149, 150, 199, 200, 299, 300, 9999].map(m), ['E', 'E', 'D', 'D', 'C', 'C', 'B', 'B', 'A', 'A', 'S', 'S', 'SS', 'SS', 'SSS', 'SSS', '∞', '∞']);
  assert.ok(Rule.RANKS.every(x => x[3].length >= 2 && x[3].length <= 3)); for (const x of Rule.RANKS) { const r = rng(5), got = new Set(); for (let i = 0; i < 60; i++) got.add(R(S(x[0]), 0, r).say); assert.equal(got.size, x[3].length); }
  assert.equal(R(S(50), 40).diff, '自己ベスト +10'); assert.equal(R(S(30), 42).diff, '自己ベストまで あと12'); assert.equal(R(S(42), 42).diff, '自己ベストと同じ'); assert.ok(!R(S(42), 42).isBest); assert.equal(R(S(5), 0).diff, '初めての記録'); assert.equal(R(S(0), 0).diff, '');
  assert.equal(R(S(57), 0, () => 0).share, '餅つきタイミング：57回 ランクB「つきたて」 食った人「もう一個くれ」 #餅つきタイミング');
  const w = t => [...t].reduce((n, c) => n + (c.charCodeAt(0) < 0x1100 ? 1 : 2), 0); let max = 0; for (const x of Rule.RANKS) for (let i = 0; i < 3; i++) max = Math.max(max, w(R(S(x[0] + 9000 * (x[0] === 300)), 0, () => i / 3).share) + 24);
  assert.ok(max <= 280); console.log('ポスト文は最長でも', max, '／280'); }
console.log('境目・糸は1度だけ・上限なし・周期の頭打ち・解禁の順・ランク・ポスト文：○');
