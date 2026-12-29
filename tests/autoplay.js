// 自動プレイ検証：node tests/autoplay.js
// index.html の中のルール本体をそのまま取り出して使うので、ゲームと検証がずれない
const fs = require('fs'), path = require('path'), assert = require('assert');
const html = fs.readFileSync(process.argv[2] || path.join(__dirname, '..', 'index.html'), 'utf8');
const Rule = new Function(html.match(/<script id="rule">([\s\S]*?)<\/script>/)[1] + ';return Rule;')(), C = Rule.C;
const rng = s => () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const gauss = r => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r());
// player(周期) がタップ時刻の配列を返す
function play(player, r) {
  const g = Rule.create(r), st = {}; let idx = -1;
  while (!g.s.end && g.s.idx < 400) {
    const c = g.s.cyc; if (c.idx === idx) { g.advance(c.end); continue; } idx = c.idx;
    for (const x of player({ ...c, r, st }).filter(x => x >= c.t && x < c.end).sort((a, b) => a - b)) { g.tap(x); if (g.s.end) break; }
    if (!g.s.end) g.advance(c.end);
  }
  return g.s;
}
/* 人の代わり。手が抜けてから at 秒後を狙い、sd だけばらつく。skip=見送り率
   rhythm=手を見ずに、いつもの調子で打ってしまう率。ためる・フェイントのときだけ、これが失敗になる（ためるは抜けたつもりで、フェイントは引っ込んだのを本物と思って打つ） */
const human = ({ at, sd, skip = 0, rhythm = 0 }) => c => {
  const { r } = c; if (r() < skip) return [];
  if (c.hold && r() < rhythm) return [c.t + .2, c.base + at + gauss(r) * sd];
  if (c.fake && r() < rhythm) return [c.fake + (c.base - C.feintAdd - c.fake) + at + gauss(r) * sd];
  return [Math.max(c.t + .01, c.t + at + gauss(r) * sd)];
};
const mash = ({ t, end, r }) => { const a = []; for (let x = t + r() / 6; x < end; x += 1 / 6 + gauss(r) * .015) a.push(x); return a; };
const blind = ({ t, end, st, r }) => { if (st.n === undefined) { st.n = t + r() * .6; st.p = .9 + r() * .3; } const a = []; while (st.n < end) { if (st.n >= t) a.push(st.n + gauss(r) * .03); st.n += st.p; } return a; };
const P = [['連打', mash], ['画面を見ず一定間隔', blind],
  ['初見', human({ at: .33, sd: .13, skip: .05, rhythm: .30 })], ['ふつう', human({ at: .27, sd: .09, skip: .02, rhythm: .12 })],
  ['慣れた人', human({ at: .23, sd: .07, rhythm: .05 })], ['上手い人', human({ at: .20, sd: .05, rhythm: .015 })]];
const N = 10000, q = (a, p) => a[Math.floor(a.length * p)], pad = x => String(x).padStart(5), mid = {}, full = {};
console.log('各' + N + '回　回数 下位10%/中央/上位10%　16回以上 35回以上 完成　完成までの秒');
for (const [name, p] of P) {
  const r = rng(1), R = []; for (let i = 0; i < N; i++) R.push(play(p, r));
  const h = R.map(s => s.hits).sort((a, b) => a - b), sec = R.filter(s => s.end === '完成').map(s => s.endAt).sort((a, b) => a - b), pc = f => pad(Math.round(R.filter(f).length / N * 100)) + '%';
  mid[name] = q(h, .5); full[name] = sec.length / N; console.log(pad(q(h, .1)) + pad(q(h, .5)) + pad(q(h, .9)) + '　' + pc(s => s.hits >= 16) + pc(s => s.hits >= 35) + pc(s => s.end === '完成') + pad(sec.length ? Math.round(q(sec, .5)) : '-') + '  ' + name);
}
assert.ok(mid['連打'] <= 2 && mid['画面を見ず一定間隔'] < mid['初見'] && mid['初見'] < mid['ふつう'] && full['ふつう'] < full['慣れた人'] && full['慣れた人'] < full['上手い人']);
// 境目
const at = f => { const g = Rule.create(rng(3)); return [g.tap(f(g.s.cyc)), g]; }, e = 1e-6;
assert.equal(at(c => c.enter + C.grace - .01)[0].kind, 'hit'); assert.equal(at(c => c.enter + C.grace + .01)[0].kind, 'fail');
assert.equal(at(c => c.end - .01)[0].kind, 'fail'); assert.equal(at(c => c.end + .01)[0].kind, 'hit');
{ const [, g] = at(c => .2); assert.equal(g.tap(.3), null); assert.equal(g.tap(g.s.cyc.enter + .1).kind, 'fail'); assert.equal(g.s.end, '未完成'); assert.equal(g.tap(9), null); assert.equal(g.s.hits, 1); }
// フレームより少し古い時刻のタップは、1つ前の周期として判定する
{ const g = Rule.create(rng(4)), c = g.s.cyc; g.advance(c.end + .01); assert.equal(g.tap(c.end - .005).kind, 'fail'); }
// 時間の制限はない：見送り続けても終わらない
{ const g = Rule.create(rng(4)); g.advance(600); assert.equal(g.s.end, null); assert.equal(g.s.hits, 0); assert.equal(g.s.cyc.n, 1); }
// 難しさの区切り：1〜15は素直、16〜34はためるだけ、35〜49はフェイントだけ、50は素直。続けて出ない。フェイント中（手が縁にある間）に打っても成功
let hl = 99, hh = 0, fl = 99, fh = 0;
for (let i = 0; i < 4000; i++) { const g = Rule.create(rng(i)); let last = -9, prev = 9, hs = 0, fs2 = 0; while (!g.s.end) { const c = g.s.cyc, n = c.n, T = Rule.period(n);
    assert.ok(!c.hold || (n >= 16 && n <= 34)); assert.ok(!c.fake || (n >= 35 && n <= 49)); if (n < 50) { assert.ok(T <= prev + e); prev = T; }
    if (c.hold || c.fake) { assert.ok(c.idx - last > 1); last = c.idx; } hs += c.hold; fs2 += !!c.fake;
    assert.equal(g.tap(c.fake ? c.fake + .1 : c.t + .2).kind, 'hit'); if (!g.s.end) g.advance(c.end); }
  assert.equal(g.s.hits, 50); assert.equal(g.s.end, '完成'); hl = Math.min(hl, hs); hh = Math.max(hh, hs); fl = Math.min(fl, fs2); fh = Math.max(fh, fs2); }
assert.ok(hl >= 1 && fl >= 1); console.log('完成までに出る数　ためる', hl + '〜' + hh, '　フェイント', fl + '〜' + fh);
// 結果とポスト文
{ const S = n => ({ hits: n, off: n < 50 ? .02 : null }), R = Rule.result;
  assert.equal(R(S(50), 23, 'お雑煮').share, '餅つきタイミング：50回ついてお雑煮が完成！ #餅つきタイミング'); assert.equal(R(S(23), 0).share, '餅つきタイミング：23/50回で未完成の餅「まだ粒が残ってる」 #餅つきタイミング');
  assert.equal(R(S(23), 20).best, '自己ベスト更新'); assert.equal(R(S(23), 0).best, ''); assert.equal(R(S(23), 40).best, '自己ベスト 40'); assert.equal(R(S(0), 0).say, 'ただの米じゃねえか'); assert.ok(!R(S(0), 0).isBest); assert.equal(R(S(23), 0).gap, 'あと0.02秒早ければ');
  const w = t => [...t].reduce((n, c) => n + (c.charCodeAt(0) < 0x1100 ? 1 : 2), 0); let max = 0; for (let n = 0; n <= 50; n++) for (const [, d] of Rule.DISHES) max = Math.max(max, w(R(S(n), 0, d).share) + 24);
  assert.ok(max <= 280); console.log('ポスト文は最長でも', max, '／280'); }
console.log('境目・即終了・時間制限なし・難しさの区切り・完成・ポスト文：○');
