// 가입 없이 쓰는 무료 AI(OVHcloud AI Endpoints, 같은 Qwen3.8-27B)로 이야기 시험 (2027-01-01)
// - 공식 문서: 열쇠 없이 IP마다·모델마다 1분에 2번 (docs.ovhcloud.com … ai-endpoints-capabilities, 2026-11-10). 보낸 글은 저장하지 않고 학습에도 쓰지 않아요 (약관 부록 10).
// - 보내는 것은 서버(worker.mjs)의 요청 글과 시험 낱말뿐이에요. 사용자 정보는 보내지 않아요.
// - 2027-01-01에 잰 것: 가입 없이 쓰면 요청 글은 1,000자까지, 답은 500토큰까지예요 → 짧은 요청 글(short.mjs)을 생각 끄고(effort none) 보내요.
// - 1분에 2번을 넘지 않게 31초씩 띄워요.
// 쓰기: node tools/story-lab/anon-run.mjs <이름> [--asks=3] [--sets=6,7,8,9,10] [--without=a,b] [--effort=none] [--max=500] [--model=Qwen3.8-27B] [--ver=S1]
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import worker, * as M from '../../server/story-worker/worker.mjs';
import { shortAsk, SHORT_VERSION } from './short.mjs';
const here = path.dirname(fileURLToPath(import.meta.url)), require = createRequire(import.meta.url);
const W = M._ || worker._, { TEST_SETS } = require('../finetune/v3/check.cjs');
const arg = (k, d) => { const a = process.argv.find(x => x.startsWith(`--${k}=`)); return a ? a.slice(k.length + 3) : d; };
const NAME = process.argv[2], ASKS = +arg('asks', 3), EFFORT = arg('effort', 'none'), MAX = +arg('max', 500), VER = arg('ver', SHORT_VERSION), SETS = arg('sets', '6,7,8,9,10').split(',').map(Number);
const URL_ = 'https://oai.endpoints.kepler.ai.cloud.ovh.net/v1/chat/completions', MODEL = arg('model', 'Qwen3.8-27B');
const without = new Set(arg('without', '').split(',').map(x => x.trim().toLowerCase()).filter(Boolean));
const WORDS = []; for (const n of SETS) for (const w of TEST_SETS[n - 1]) if (!WORDS.some(x => x[0].toLowerCase() === w[0].toLowerCase())) WORDS.push(w);
const res = { name: NAME, title: `${NAME} · OVHcloud(가입 없이) ${MODEL} 생각 ${EFFORT} · 짧은 글 ${VER}`, model: MODEL, effort: EFFORT, host: 'ovh-anonymous', words: WORDS.map(w => w[0]), parts: [], failedParts: [], storyGroups: [] };
const save = () => fs.writeFileSync(path.join(here, `grp-${NAME}.json`), JSON.stringify(res, null, 1));
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function ask(words) {
  const t0 = Date.now(), r = { ms: 0, first: 0, thinkAt: 0, answerAt: 0, text: '', thinking: '', usage: null, finish: '', status: 0 };
  const at = () => Math.round((Date.now() - t0) / 100) / 10;
  const resp = await fetch(URL_, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({
    model: MODEL, messages: [{ role: 'user', content: shortAsk(words, 1000, VER) }],
    max_tokens: MAX, temperature: 0.7, reasoning_effort: EFFORT, stream: true, stream_options: { include_usage: true } }) });
  r.status = resp.status;
  if (!resp.ok) { r.error = (await resp.text()).slice(0, 300); r.ms = Date.now() - t0; return r; }
  let buf = '';
  const dec = new TextDecoder();
  try {
    for await (const chunk of resp.body) {
      buf += dec.decode(chunk, { stream: true });
      let i; while ((i = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
        if (!line.startsWith('data:')) continue;
        const d = line.slice(5).trim(); if (!d || d === '[DONE]') continue;
        let j; try { j = JSON.parse(d); } catch { continue; }
        if (!r.first) r.first = at();
        if (j.usage) r.usage = j.usage;
        const c = j.choices && j.choices[0]; if (!c) continue;
        if (c.finish_reason) r.finish = c.finish_reason;
        const dl = c.delta || {}, th = dl.reasoning_content || dl.reasoning || '';
        if (th) { if (!r.thinkAt) r.thinkAt = at(); r.thinking += th; }
        if (dl.content) { if (!r.answerAt) r.answerAt = at(); r.text += dl.content; }
      }
    }
  } catch (e) { r.error = String(e.message || e).slice(0, 200); }
  r.ms = Date.now() - t0; return r;
}
let rest = WORDS.filter(w => !without.has(w[0].toLowerCase())), fails = 0, last = 0, half = false;
for (let k = 1; k <= ASKS; k++) {
  const show = half ? rest.slice(Math.floor(rest.length / 2)) : rest; half = false;
  if (show.length < 8) break;
  await sleep(Math.max(0, last + 31000 - Date.now())); last = Date.now();
  const r = await ask(show), g = ((W.groupsOf(r.text) || {}).groups || [])[0], inList = new Set(show.map(w => w[0].toLowerCase()));
  const used = (g && Array.isArray(g.words) ? g.words : []).map(y => String((y && (y.word ?? y)) || '').trim().toLowerCase()).filter(w => inList.has(w));
  const u = r.usage || {}, out = +u.completion_tokens || 0, sec = Math.round(r.ms / 1000);
  const row = { part: k, words: show.map(w => w[0]), used, ms: r.ms, first: r.first, thinkAt: r.thinkAt, answerAt: r.answerAt, finish: r.finish, usage: r.usage, status: r.status, error: r.error || '', thinking: r.thinking, text: r.text };
  console.log(`이야기 ${k}/${ASKS}: 단어 ${show.length}개 (요청 ${shortAsk(show, 1000, VER).length}자) → ${used.join(', ') || '없음'} · ${sec}초 · 입력 ${u.prompt_tokens || '?'} 출력 ${out} (초당 ${out ? (out / (r.ms / 1000)).toFixed(0) : '?'}) · 끝 ${r.finish || '-'} ${r.status !== 200 || r.error ? `· 오류 ${r.status} ${r.error || ''}` : ''}`);
  if (used.length >= 4) {
    res.parts.push(row); res.storyGroups.push({ scene: g.scene, problem: g.problem, title: g.title, story: g.story, words: g.words.map(x => x.word || x) });
    console.log(`  [${g.title}]${g.plan ? `\n  (계획) ${g.plan.join(' / ')}` : ''}\n  ${(g.story || []).join('\n  ')}`);
    rest = rest.filter(w => !used.includes(w[0].toLowerCase()));
  } else { res.failedParts.push(row); save(); if (r.status === 429) { console.log('  1분 한도 → 60초 쉬기'); await sleep(60000); } if (++fails === 2) break; half = r.status === 200; }
  save();
}
