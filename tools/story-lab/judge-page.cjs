// 이야기 후보 판정 페이지 만들기 (2026-12-17: 예전 scratch의 mkg·buildg를 저장소로 옮겼어요. 컨테이너가 바뀌면 scratch가 사라져요)
// 쓰기:
//   node tools/story-lab/judge-page.cjs --runs v34-1 --out <파일> --label 34판 --section '34판 · 12월 18일' \
//     --sub 'Qwen 3.8 27B 생각 보통 · 34판 · 12월 18일' --how '<p>…</p>' [--key v34-judge-draft] [--id v34] [--all] [--dir <grp 파일 폴더>]
// - grp-<이름>.json(eval-group.cjs 결과)의 storyGroups를 앱의 svReadGroups로 읽어요 → 게임 고르기 화면에 나올지, {영어|뜻} 표시, 빠진 단어.
// - 기본은 게임에 나올 후보만 넣어요. --all이면 안 나올 후보도 점선 카드로 넣어요.
// - --mix: 여러 판의 이야기를 번갈아 섞어요 (어느 판인지 가리고 견주기). 어느 카드가 어느 판인지는 --map <파일>에 적어요.
// - --lib 10 [--lib-seed 20270101] [--lib-section '…']: 이미 있는 모범 이야기 1,200편(tools/finetune/v3/stories)에서 무작위로 뽑아 뒤에 붙여요 (2027-01-01 이야기 도서관).
// - 쓴 파일을 Artifact로 올려요 (판정 페이지 https://claude.ai/artifact/FzdnKq41rQPNaEzJ4oNCfj, 같은 url로). 확인은 judge-check.cjs.
// - 판정은 페이지의 db(verdicts 모음)에 카드 id(예: v34-01)로 저장돼요. 날마다 다른 id가 되게 --id를 판 이름으로 줘요.
const fs = require('fs'), path = require('path');
const { TEST_SETS, bootPage } = require('../finetune/v3/check.cjs');

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 && i + 1 < process.argv.length ? process.argv[i + 1] : d; };
const has = k => process.argv.includes('--' + k);
const runs = String(arg('runs', '')).split(',').map(s => s.trim()).filter(Boolean), out = arg('out');
if (!runs.length || !out) {
  console.error("쓰기: --runs <이름,…> --out <파일> [--label 34판] [--section '…'] [--sub '…'] [--how '<p>…</p>'] [--key …] [--id …] [--all] [--dir …]");
  process.exit(2);
}
const DIR = arg('dir', __dirname), ID = arg('id', runs[0].replace(/-\d+$/, ''));
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const p = bootPage(), byRun = [];
for (const run of runs) {
  const DATA = []; byRun.push(DATA);
  const res = JSON.parse(fs.readFileSync(path.join(DIR, `grp-${run}.json`), 'utf8'));
  // 단어와 품사: eval-group.cjs와 같은 시험 묶음, 같은 순서로 (결과 파일에는 품사가 없어요)
  const words = [];
  for (const s of res.sets || []) for (const w of TEST_SETS[s - 1] || []) if (!words.some(x => x[0].toLowerCase() === w[0].toLowerCase())) words.push(w);
  const byLow = {}, rows = {};
  for (const [en, ko, pos] of words) { byLow[en.toLowerCase()] = en; rows[en] = { en, ko, pos }; }
  const groups = res.storyGroups || [], covered = new Set();
  let shown = 0;
  for (const g of groups) {
    const got = p.json(`svReadGroups(${JSON.stringify([g])}, ${JSON.stringify(byLow)}, ${JSON.stringify(rows)})`)[0];
    const ws = [...new Set((g.words || []).map(w => byLow[String((w && w.word) || w).toLowerCase()]).filter(Boolean))];
    let lines, missing = [];
    if (got) { lines = got.lines; shown++; got.words.forEach(w => covered.add(w)); }
    else {
      lines = p.json(`svRetag(${JSON.stringify(ws.map(w => [w, rows[w].ko, rows[w].pos]))}, ${JSON.stringify((g.story || []).map(String))})`);
      missing = ws.filter(w => !lines.some(l => l.includes('{' + w + '|')));
    }
    if (!got && !has('all')) continue;
    DATA.push({ run, section: arg('section', run), label: arg('label', run), title: (got && got.title) || g.title || '',
      lines, words: ws.map(w => ({ en: w, ko: rows[w].ko })), shown: !!got, missing });
  }
  console.log(`${run}: 후보 ${groups.length}개 · 게임에 보일 것 ${shown}개 · 단어 ${words.length}개 가운데 ${covered.size}개 · ${res.neurons ?? '?'} Neuron`);
}
p.close();
// 차례: 판마다 차례로, --mix면 번갈아
const DATA = has('mix') ? Array.from({ length: Math.max(...byRun.map(r => r.length)) }, (_, i) => byRun.map(r => r[i]).filter(Boolean)).flat() : byRun.flat();
DATA.forEach((d, i) => { d.id = `${ID}-${String(i + 1).padStart(2, '0')}`; });
// 이야기 도서관에서 무작위로 (씨앗이 같으면 같은 이야기)
const LIB = Number(arg('lib', 0));
if (LIB) {
  const dir = path.join(__dirname, '../finetune/v3/stories'), all = [], seed = Number(arg('lib-seed', 20270101));
  for (const f of fs.readdirSync(dir).sort()) { const j = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')); for (const s of (Array.isArray(j) ? j : (j.stories || Object.values(j)))) all.push(s); }
  let a = seed >>> 0; // mulberry32
  const rnd = () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const pick = new Set(); while (pick.size < Math.min(LIB, all.length)) pick.add(Math.floor(rnd() * all.length));
  [...pick].forEach((n, i) => { const s = all[n]; DATA.push({ run: `lib#${n}`, id: `lib${seed}-${String(i + 1).padStart(2, '0')}`, section: arg('lib-section', '이야기 도서관'), label: arg('lib-label', '도서관'), title: s.t, lines: s.l, words: s.w.map(([en, ko]) => ({ en, ko })), shown: true, missing: [] }); });
  console.log(`도서관 ${all.length}편에서 ${pick.size}편 (씨앗 ${seed})`);
}
DATA.forEach((d, i) => { d.n = i + 1; });
if (arg('map')) fs.writeFileSync(arg('map'), JSON.stringify(DATA.map(d => ({ id: d.id, n: d.n, run: d.run, title: d.title, words: d.words.map(w => w.en) })), null, 1));
DATA.forEach(d => { delete d.run; });

const tpl = fs.readFileSync(path.join(__dirname, 'judge-template.html'), 'utf8').replace(/^<!--[\s\S]*?-->\n/, '');
const html = tpl
  .replace('__SUB__', () => esc(`${arg('sub', runs.join(', '))} · ${DATA.length}편`))
  .replace('__HOW__', () => arg('how', ''))
  .replace('__DATA__', () => JSON.stringify(DATA).replace(/</g, '\\u003c'))
  .replace(/__KEY__/g, () => JSON.stringify(arg('key', `${ID}-judge-draft`)));
fs.writeFileSync(out, html);
console.log(`${out}: 카드 ${DATA.length}장`);
