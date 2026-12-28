// 自動プレイ検証：node tests/autoplay.js
// index.html の中のルール本体をそのまま取り出して使うので、ゲームと検証がずれない
const fs = require('fs'), path = require('path'), assert = require('assert');
const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const src = html.match(/<script id="rule">([\s\S]*?)<\/script>/)[1];
const Rule = new Function(src + ';return Rule;')(), C = Rule.C;
const rng = s => () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const gauss = r => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r());
// player(周期) がタップ時刻の配列を返す
function play(player, r) {
  const g = Rule.create(r), st = {};
  let idx = -1;
  while (!g.s.end) {
    const c = g.s.cyc;
    if (c.idx !== idx) {
      idx = c.idx;
      for (const x of player({ t: c.t, T: c.base - c.t, enter: c.enter, end: c.end, r, st, thread: g.s.thread }).filter(x => x >= c.t && x < c.end).sort((a, b) => a - b)) {
        const q = g.tap(x);
        if (g.s.end || (q && q.kind === 'fail')) break;
      }
    }
    if (!g.s.end) g.advance(Math.max(g.s.stunUntil, c.t) > c.t ? g.s.stunUntil : c.end);
  }
  return g.s;
}
// sd=ばらつき lead=手が入る何秒前を狙うか slip=でたらめに打つ率 skip=見送り率 seek=糸があるときぎりぎりを狙う
const human = ({ sd, lead, slip = 0, skip = 0, seek }) => ({ t, T, enter, r, thread }) => {
  if (r() < skip) return []; if (r() < slip) return [t + r() * T];
  return [Math.max(t + 0.02, enter - (seek && thread ? Math.min(lead, .07) : lead) + gauss(r) * sd)];
};
const mash = ({ t, end, r }) => { const a = []; for (let x = t + r() / 6; x < end; x += 1 / 6 + gauss(r) * .015) a.push(x); return a; };
const noise = ({ t, end, r }) => { const a = []; let x = t - Math.log(1 - r()); while (x < end) { a.push(x); x -= Math.log(1 - r()); } return a; };
const blind = ({ t, end, st, r }) => { if (st.n === undefined) { st.n = t + r() * .6; st.p = .9 + r() * .3; } const a = []; while (st.n < end) { if (st.n >= t) a.push(st.n + gauss(r) * .03); st.n += st.p; } return a; };
const P = [['でたらめ', noise, 3.9], ['連打', mash, 5.8], ['一定間隔', blind, 8.0],
  ['初見', human({ sd: .13, lead: .28, slip: .08, skip: .10 }), 19.5], ['ふつう', human({ sd: .08, lead: .24, slip: .03, skip: .03 }), 29.9],
  ['上手い・安全打ち', human({ sd: .045, lead: .24, slip: .005, seek: true }), 32.2], ['上手い・ぎりぎり狙い', human({ sd: .045, lead: .07, slip: .005 }), 48.9], ['達人・ぎりぎり狙い', human({ sd: .025, lead: .05 }), 51.6]];
const N = 10000, q = (a, p) => a[Math.floor(a.length * p)];
console.log('合計m（各' + N + '回）  下位10%  中央  上位10%  仕様書の中央');
let ok = true;
for (const [name, p, want] of P) {
  const r = rng(1), a = []; for (let i = 0; i < N; i++) a.push(play(p, r).total); a.sort((x, y) => x - y);
  const m = q(a, .5), good = Math.abs(m - want) <= 1; ok = ok && good;
  console.log([q(a, .1), m, q(a, .9), want].map(x => x.toFixed(1).padStart(7)).join(''), good ? ' ○' : ' ×', name);
}
// 15秒ごろに1回だけ失敗
const failAt = (at, p) => () => { let z = false; return a => { if (!z && a.t >= at) { z = true; return [a.enter + .12]; } return p(a); }; };
for (const [n, p] of [['救済を狙わない', human({ sd: .045, lead: .24 })], ['救済を決める', human({ sd: .045, lead: .24, seek: true })]]) {
  const r = rng(2), a = []; for (let i = 0; i < N; i++) a.push(play(failAt(15, p)(), r).total); a.sort((x, y) => x - y);
  console.log('15秒で1回失敗・' + n, q(a, .5).toFixed(1) + 'm');
}
// 境目
const at = (f, before) => { const g = Rule.create(rng(3)); if (before) before(g); const c = g.s.cyc; return [g.tap(f(c)), g]; };
const e = 1e-6;
assert.equal(at(c => c.enter - C.just - .01)[0].just, false); assert.equal(at(c => c.enter - C.just + e)[0].just, true);
assert.equal(at(c => c.enter + C.grace - .01)[0].just, true); assert.equal(at(c => c.enter + C.grace + .01)[0].kind, 'fail');
assert.equal(at(c => c.end - .01)[0].kind, 'fail'); assert.equal(at(c => c.end + .01)[0].kind, 'hit');
{ const [, g] = at(c => .2); assert.equal(g.tap(.3), null); assert.equal(g.tap(g.s.cyc.enter + .1).kind, 'fail'); const f = g.s.stunUntil; assert.equal(g.tap(f - .01), null); assert.equal(g.tap(f + .01).kind, 'hit'); }
// フレームより少し古い時刻のタップは、1つ前の周期として判定する
{ const g = Rule.create(rng(4)), c = g.s.cyc; g.advance(c.end + .01); assert.equal(g.tap(c.end - .005).kind, 'fail'); }
// 救済：8連続の前は出ない、出たら1回だけ、コンボ8へ
{ const g = Rule.create(rng(5)); for (let i = 0; i < 7; i++) { g.tap(g.s.cyc.enter - .3); g.advance(g.s.cyc.end); } g.tap(g.s.cyc.enter + .1); assert.equal(g.s.thread, false); }
{ const g = Rule.create(rng(5)), step = d => { const q = g.tap(g.s.cyc.enter + d); g.advance(q.kind === 'fail' ? g.s.stunUntil : g.s.cyc.end); return q; };
  for (let i = 0; i < 8; i++) step(-.3); step(.1); assert.equal(g.s.thread, true); step(-.3); step(.1); assert.equal(g.s.thread, true);
  const h = step(-.01); assert.ok(h.rescue && h.combo === 9 && Math.abs(h.add - .3 * 1.09 ** 8 * 1.6) < 1e-9); for (let i = 0; i < 8; i++) step(-.3); step(.1); assert.equal(g.s.thread, false); }
// ためる：失敗なしなら必ず3度、10〜22秒、続けて出ない。30.5秒までに終わる
for (let i = 0; i < 3000; i++) { const g = Rule.create(rng(i)); let l = -9; while (!g.s.end) { const c = g.s.cyc; if (c.hold) { assert.ok(c.t >= 10 && c.t <= 22 && c.idx - l > 1); l = c.idx; } g.tap(c.enter - .24); g.advance(c.end); } assert.equal(g.s.holds, 3); assert.equal(g.s.end, '完走'); assert.ok(g.s.endAt < 30.5); }
// 異名は14種すべてに到達できる
{ const r = rng(9), seen = {}; const ps = P.map(x => x[1]).concat(() => []); for (let i = 0; i < 40000; i++) seen[Rule.result(play(ps[i % ps.length], r)).name] = 1; assert.equal(Object.keys(seen).length, 14); assert.equal(Rule.NAMES.length, 14); }
// 自己ベストとの差・シェア文・糸の記号
{ const base = { total: 34.2, hits: 25, justs: 3, fails: 1, skips: 0, holdFails: 0, off: .018, rescued: true, thread: false, end: '完走' }, R = (o, b) => Rule.result({ ...base, ...o }, b);
  assert.equal(R({}, 0).diff, ''); assert.ok(R({}, 0).isBest); assert.equal(R({}, 30.1).diff, '自己ベスト +4.1m'); assert.equal(R({}, 36).diff, '自己ベストまで 1.8m'); assert.ok(!R({}, 36).isBest);
  assert.equal(R({}, 34.2).diff, '自己ベストと同じ'); assert.ok(!R({ total: 0, hits: 0 }, 0).isBest);
  assert.equal(R({ off: .06 }, 0).share, '餅つきタイミング：34.2m【糸1本で命を繋いだ】あと0.06秒早ければ（30秒） #餅つきタイミング');
  assert.equal(R({}, 0).thread, 'saved'); assert.equal(R({ rescued: false, thread: true }, 0).thread, 'cut'); assert.equal(R({ rescued: false }, 0).thread, ''); }
// シェア文：1行で、Xの数え方（全角2・半角1、上限280）でURL（23）を足しても余裕がある
{ const w = t => [...t].reduce((n, c) => n + (c.charCodeAt(0) < 0x1100 ? 1 : 2), 0); let max = 0;
  for (const [n, ex] of Rule.NAMES) { const t = `餅つきタイミング：99.9m【${n}】${ex.length > 11 ? ex : 'あと0.10秒早ければ'}（30秒） #餅つきタイミング`; assert.ok(!/\n/.test(t)); max = Math.max(max, w(t) + 24); } assert.ok(max <= 200, 'シェア文が長すぎる ' + max); }
console.log('境目・救済・ためる・終わり方・異名14種・自己ベスト・シェア文：○');
if (!ok) { console.log('仕様書の中央値から1mを超えてずれています'); process.exit(1); }
