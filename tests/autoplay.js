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
      for (const x of player({ t: c.t, T: c.base - c.t, enter: c.enter, end: c.end, r, st }).filter(x => x >= c.t && x < c.end).sort((a, b) => a - b)) {
        g.tap(x); if (g.s.end) break;
      }
    }
    if (!g.s.end) g.advance(c.end);
  }
  return g.s;
}
// sd=ばらつき lead=手が入る何秒前を狙うか slip=でたらめに打つ率 skip=見送り率
const human = ({ sd, lead, slip = 0, skip = 0 }) => ({ t, T, enter, r }) => {
  if (r() < skip) return []; if (r() < slip) return [t + r() * T];
  return [Math.max(t + 0.02, enter - lead + gauss(r) * sd)];
};
const mash = ({ t, end, r }) => { const a = []; for (let x = t + r() / 6; x < end; x += 1 / 6 + gauss(r) * .015) a.push(x); return a; };
const noise = ({ t, end, r }) => { const a = []; let x = t - Math.log(1 - r()); while (x < end) { a.push(x); x -= Math.log(1 - r()); } return a; };
const blind = ({ t, end, st, r }) => { if (st.n === undefined) { st.n = t + r() * .6; st.p = .9 + r() * .3; } const a = []; while (st.n < end) { if (st.n >= t) a.push(st.n + gauss(r) * .03); st.n += st.p; } return a; };
const P = [['放置', () => []], ['でたらめ', noise], ['連打', mash], ['一定間隔', blind],
  ['初見', human({ sd: .13, lead: .28, slip: .08, skip: .10 })], ['ふつう', human({ sd: .08, lead: .24, slip: .03, skip: .03 })], ['ふつう・ぎりぎり狙い', human({ sd: .08, lead: .07, slip: .03, skip: .03 })],
  ['上手い・安全打ち', human({ sd: .045, lead: .24, slip: .005 })], ['上手い・ぎりぎり狙い', human({ sd: .045, lead: .07, slip: .005 })], ['達人・ぎりぎり狙い', human({ sd: .025, lead: .05 })]];
const N = 10000, q = (a, p) => a[Math.floor(a.length * p)], num = x => String(x).padStart(5);
console.log('各' + N + '回　旨さ 下位10%/中央/上位10%　回数 中央　秒 中央　つききった率');
const mid = {};
for (const [name, p] of P) {
  const r = rng(1), R = []; for (let i = 0; i < N; i++) R.push(play(p, r));
  const a = R.map(Rule.taste).sort((x, y) => x - y), h = R.map(s => s.hits).sort((x, y) => x - y), e = R.map(s => s.endAt).sort((x, y) => x - y);
  mid[name] = q(a, .5); console.log(num(q(a, .1)) + num(q(a, .5)) + num(q(a, .9)) + '　' + num(q(h, .5)) + num(q(e, .5).toFixed(1)) + num(Math.round(R.filter(s => !s.fails).length / N * 100)) + '%  ' + name);
}
// 上手いほど旨い・適当は旨くならない
assert.equal(mid['放置'], 0); for (const n of ['でたらめ', '連打', '一定間隔']) assert.ok(mid[n] < mid['初見'], n);
assert.ok(mid['初見'] < mid['ふつう'] && mid['ふつう'] <= mid['上手い・安全打ち'] + 2 && mid['上手い・安全打ち'] < mid['上手い・ぎりぎり狙い']);
// 境目
const at = f => { const g = Rule.create(rng(3)); return [g.tap(f(g.s.cyc)), g]; }, e = 1e-6;
assert.equal(at(c => c.enter - C.just - .01)[0].just, false); assert.equal(at(c => c.enter - C.just + e)[0].just, true);
assert.equal(at(c => c.enter + C.grace - .01)[0].just, true); assert.equal(at(c => c.enter + C.grace + .01)[0].kind, 'fail');
assert.equal(at(c => c.end - .01)[0].kind, 'fail'); assert.equal(at(c => c.end + .01)[0].kind, 'hit');
// 1回手をついたら、その場で終わり。以後のタップは無視
{ const [, g] = at(c => .2); assert.equal(g.tap(.3), null); assert.equal(g.tap(g.s.cyc.enter + .1).kind, 'fail'); assert.equal(g.s.end, '事故'); assert.equal(g.tap(5), null); assert.equal(g.s.hits, 1); }
// フレームより少し古い時刻のタップは、1つ前の周期として判定する
{ const g = Rule.create(rng(4)), c = g.s.cyc; g.advance(c.end + .01); assert.equal(g.tap(c.end - .005).kind, 'fail'); }
// 失敗なしなら「ためる」は必ず3度、10〜22秒、続けて出ない。30.5秒までに終わる。全部ぎりぎりで旨さ100
let lo = 99, hi = 0;
for (let i = 0; i < 3000; i++) { for (const d of [-.24, -.02]) { const g = Rule.create(rng(i)); let l = -9; while (!g.s.end) { const c = g.s.cyc; if (c.hold) { assert.ok(c.t >= 10 && c.t <= 22 && c.idx - l > 1); l = c.idx; } g.tap(c.enter + d); g.advance(c.end); }
  assert.equal(g.s.holds, 3); assert.equal(g.s.end, '完走'); assert.ok(g.s.endAt < 30.5); lo = Math.min(lo, g.s.hits); hi = Math.max(hi, g.s.hits); assert.equal(Rule.taste(g.s), d < -.1 ? 80 : 100); } }
console.log('つききったときの回数', lo, '〜', hi);
// 感想は全部に到達できる
{ const r = rng(9), say = {}, aside = {}, ps = P.map(x => x[1]); for (let i = 0; i < 60000; i++) { const o = Rule.result(play(ps[i % ps.length], r), 0); say[o.say] = aside[o.aside] = 1; }
  assert.deepEqual(Rule.SAY.map(x => x[1]).filter(x => !say[x]), []); assert.deepEqual(Rule.ASIDE.map(x => x[0]).filter(x => !aside[x]), []); }
// 自己ベストとポスト文
{ const b = { hits: 19, justs: 4, fails: 1, skips: 0, holdFails: 0, off: .06, lastFin: false, end: '事故' }, R = (o, x) => Rule.result({ ...b, ...o }, x);
  assert.equal(R({}, 0).taste, 52); assert.equal(R({}, 0).diff, '旨さ52'); assert.ok(R({}, 0).isBest); assert.equal(R({}, 50).diff, '旨さ52（自己ベスト +2）'); assert.equal(R({}, 80).diff, '旨さ52（自己ベスト 80）'); assert.equal(R({}, 52).diff, '旨さ52（自己ベストと同じ）'); assert.ok(!R({}, 52).isBest);
  assert.equal(R({}, 0).share, '餅つきタイミング：19回ついた餅を食った人の感想「惜しい、もうひとつき」「ここまで来て指の味だ」 #餅つきタイミング');
  assert.equal(R({ hits: 0, justs: 0, fails: 0, off: null, end: '見送り' }, 0).share, '餅つきタイミング：一回もつかなかった米を食った人の感想「ただの米じゃねえか」「で、いつつくんだ？」 #餅つきタイミング');
  const w = t => [...t].reduce((n, c) => n + (c.charCodeAt(0) < 0x1100 ? 1 : 2), 0); let max = 0; // Xの数え方：全角2・半角1、URLは23、上限280
  for (const [, x] of Rule.SAY) for (const [y] of Rule.ASIDE) max = Math.max(max, w(`餅つきタイミング：一回もつかなかった米を食った人の感想「${x}」「${y}」 #餅つきタイミング`) + 24); assert.ok(max <= 280); console.log('ポスト文は最長でも', max, '／280'); }
console.log('境目・即終了・ためる・旨さ・感想・自己ベスト・ポスト文：○');
