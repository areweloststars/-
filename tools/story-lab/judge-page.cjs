// 이야기 후보 판정 페이지 만들기 (2026-12-17: 예전 scratch의 mkg·buildg를 저장소로 옮겼어요. 컨테이너가 바뀌면 scratch가 사라져요)
// 쓰기:
//   node tools/story-lab/judge-page.cjs --runs v34-1 --out <파일> --label 34판 --section '34판 · 12월 18일' \
//     --sub 'Qwen 3.8 27B 생각 보통 · 34판 · 12월 18일' --how '<p>…</p>' [--key v34-judge-draft] [--id v34] [--all] [--dir <grp 파일 폴더>]
// - grp-<이름>.json(eval-group.cjs 결과)의 storyGroups를 앱의 svReadGroups로 읽어요 → 게임 고르기 화면에 나올지, {영어|뜻} 표시, 빠진 단어.
// - 기본은 게임에 나올 후보만 넣어요. --all이면 안 나올 후보도 점선 카드로 넣어요.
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

const p = bootPage(), DATA = [];
for (const run of runs) {
  const res = JSON.parse(fs.readFileSync(path.join(DIR, `grp-${run}.json`), 'utf8'));
  // 단어와 품사: eval-group.cjs와 같은 시험 묶음, 같은 순서로 (결과 파일에는 품사가 없어요)
  const words = [];
  for (const s of res.sets || []) for (const w of TEST_SETS[s - 1] || []) if (!words.some(x => x[0].toLowerCase() === w[0].toLowerCase())) words.push(w);
  const byLow = {}, rows = {};
  for (const [en, ko, pos] of words) { byLow[en.toLowerCase()] = en; rows[en] = { en, ko, pos }; }
  const groups = res.storyGroups || [], covered = new Set();
  let shown = 0;
  for (const g of groups) {
    const got = p.json(`svReadGroups(${JSON.stringify({ groups: [g] })}, ${JSON.stringify(byLow)}, ${JSON.stringify(rows)})`)[0];
    const ws = [...new Set((g.words || []).map(w => byLow[String((w && w.word) || w).toLowerCase()]).filter(Boolean))];
    let lines, missing = [];
    if (got) { lines = got.lines; shown++; got.words.forEach(w => covered.add(w)); }
    else {
      lines = p.json(`svRetag(${JSON.stringify(ws.map(w => [w, rows[w].ko, rows[w].pos]))}, ${JSON.stringify((g.story || []).map(String))})`);
      missing = ws.filter(w => !lines.some(l => l.includes('{' + w + '|')));
    }
    if (!got && !has('all')) continue;
    const n = DATA.length + 1;
    DATA.push({ id: `${ID}-${String(n).padStart(2, '0')}`, n, section: arg('section', run), label: arg('label', run), title: (got && got.title) || g.title || '',
      lines, words: ws.map(w => ({ en: w, ko: rows[w].ko })), shown: !!got, missing });
  }
  console.log(`${run}: 후보 ${groups.length}개 · 게임에 보일 것 ${shown}개 · 단어 ${words.length}개 가운데 ${covered.size}개 · ${res.neurons ?? '?'} Neuron`);
}
p.close();

const tpl = fs.readFileSync(path.join(__dirname, 'judge-template.html'), 'utf8').replace(/^<!--[\s\S]*?-->\n/, '');
const html = tpl
  .replace('__SUB__', () => esc(`${arg('sub', runs.join(', '))} · ${DATA.length}편`))
  .replace('__HOW__', () => arg('how', ''))
  .replace('__DATA__', () => JSON.stringify(DATA).replace(/</g, '\\u003c'))
  .replace(/__KEY__/g, () => JSON.stringify(arg('key', `${ID}-judge-draft`)));
fs.writeFileSync(out, html);
console.log(`${out}: 카드 ${DATA.length}장`);
