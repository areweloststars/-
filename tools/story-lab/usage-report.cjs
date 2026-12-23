// 시험 한 판의 토큰 기록을 자세히 써요 (2026-12-23 사용자가 정함: 시험은 기록을 자세히, 토큰을 많이 쓰면 요청 글을 고쳐 덜 쓰게 연구,
// 토큰을 적게 쓰고 답이 나오면 그 비결을 철저히 분석).
// 쓰기: node tools/story-lab/usage-report.cjs <판 이름>... [--out 파일]
// tools/story-lab/grp-<판>.json(시험 도구가 남김)을 읽어, 묻기마다 시간·토큰·Neuron·끝난 까닭, 생각 글이 어디에 쓰였는지를 마크다운으로 써요.
// 12-23 이전 판은 첫 글자·답 시작·끝난 까닭 기록이 없고, 생각 글은 뒤쪽 2만 자만 남아 있어요.
const fs = require('fs'), path = require('path');
const args = process.argv.slice(2), at = args.indexOf('--out'), out = at >= 0 ? args.splice(at, 2)[1] : '';
const N = n => (n == null ? '–' : Math.round(n).toLocaleString('en-US'));
const sec = ms => (ms ? (ms / 1000).toFixed(0) + '초' : '–');
const cnt = (t, re) => (String(t).match(re) || []).length;
// 생각 글에서 세는 것: 되돌아보는 말(고쳐 생각한 횟수), 규칙 다시 읽기, 장면 후보, 초안(1.로 시작하는 문장 목록)
const MARKS = [['Wait', /\bWait\b/g], ['Actually', /\bActually\b/g], ['Hmm', /\bHmm+\b/g], ['Let me', /\bLet me\b/g], ['But', /\bBut\b/g],
  ['규칙 다시 읽기', /re-?read|look at the rule|다시 읽/gi], ['점검', /\b[Cc]heck(ing|list)?\b|점검/g]];
const why = s => (s.finish === 'stop' ? '다 씀' : s.finish === 'length' ? '글자 한도에 닿음' : s.ms >= 295000 && (s.out || 0) <= 1 ? '5분에 끊김 (값 0)' : s.finish || (s.est ? '모름 (어림)' : '모름'));
function thinkRow(name, t, words) {
  t = String(t || '');
  if (!t) return null;
  const per = (words || []).map(w => [w, cnt(t, new RegExp('\\b' + String(w).replace(/[^a-z ]/gi, '') + '\\b', 'gi'))]).sort((a, b) => b[1] - a[1]);
  const han = cnt(t, /[\uac00-\ud7a3]/g), lat = cnt(t, /[A-Za-z]/g);
  return `| ${name} | ${N(t.length)} | ${Math.round((100 * han) / Math.max(1, han + lat))}% | ${MARKS.map(([, re]) => cnt(t, re)).join(' | ')} | ${cnt(t, /Scene idea|\*\*Scene|another angle|different scene|another scene|Option [A-Z0-9]\b/gi)} | ${cnt(t, /(^|\n)\s*1\.\s/g)} | ${cnt(t, /leftover/gi)} | ${per.slice(0, 3).map(([w, n]) => `${w} ${n}`).join(', ')} |`;
}
function report(name) {
  const file = path.join(__dirname, `grp-${name}.json`);
  if (!fs.existsSync(file)) return `## ${name}\n\n(기록 파일이 없어요: ${file})\n`;
  let r = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (Array.isArray(r)) r = r[0];
  const words = (r.words || []).map(w => (Array.isArray(w) ? w[0] : w.en || w));
  const steps = r.steps || [], total = steps.reduce((a, s) => a + (s.neurons || 0), 0), ms = steps.reduce((a, s) => a + (s.ms || 0), 0);
  const sg = r.storyGroups || [], inStory = sg.reduce((a, g) => a + (g.words || []).length, 0);
  const L = [`## ${name} · ${String(r.model || '').split('/').pop()} 생각 ${r.effort || '?'} · 단어 ${words.length}개`, '',
    `- 모두 **${N(total)} Neuron**, 묻기 ${steps.length}번 (합 ${sec(ms)}). 이야기 **${sg.length}편** (단어 ${inStory}개).`];
  // 12-23 이전 판은 끝난 까닭이 없어서, 출력이 글자 한도(3,000·8,000·1만 2천)와 꼭 같으면 한도에 닿은 것으로 봐요
  const wasted = steps.filter(s => (s.finish === 'length' || (s.finish == null && [3000, 8000, 12000].includes(s.out))) && (s.neurons || 0) > 100);
  if (wasted.length) L.push(`- 글자 한도까지 생각만 하고 답이 없던 묻기 ${wasted.length}번: ${N(wasted.reduce((a, s) => a + (s.neurons || 0), 0))} Neuron.`);
  const cut = steps.filter(s => s.ms >= 295000 && (s.out || 0) <= 1);
  if (cut.length) L.push(`- 5분에 끊긴 묻기 ${cut.length}번 (값 0쯤).`);
  L.push('', '| 묻기 | 걸린 시간 | 첫 글자 | 생각 시작 | 답 시작 | 입력 토큰 | 출력 토큰 | 초당 토큰 | 생각 글 | 답 글 | Neuron | 끝난 까닭 |', '|---|---|---|---|---|---|---|---|---|---|---|---|');
  for (const s of steps) {
    const rt = s.usage && s.usage.completion_tokens_details && s.usage.completion_tokens_details.reasoning_tokens;
    L.push(`| ${s.label ? s.label + ' · ' : ''}${s.step} | ${sec(s.ms)} | ${sec(s.first)} | ${sec(s.thinkAt)} | ${sec(s.answerAt)} | ${N(s.in)} | ${N(s.out)}${rt ? ` (생각 ${N(rt)})` : ''} | ${s.out > 1 && s.ms ? (s.out / (s.ms / 1000)).toFixed(1) : '–'} | ${N(s.think)}자 | ${s.answer != null ? N(s.answer) + '자' : '–'} | ${N(s.neurons)} | ${why(s)} |`);
  }
  // 생각 글: 12-23부터는 조각마다(parts·failedParts) 전체, 그 전 판은 첫 묻기의 뒤쪽 2만 자(passes[0].thinking)
  const rows = [];
  for (const p of r.parts || []) { rows.push(thinkRow(`조각 ${p.part} (답 받음)`, p.thinking, p.words)); if (p.rescueThinking) rows.push(thinkRow(`조각 ${p.part} 다시 쓰기`, p.rescueThinking, p.words)); }
  for (const p of r.failedParts || []) rows.push(thinkRow(`조각 ${p.part} (답 없음)`, p.thinking, p.words));
  if (!rows.length && r.passes && r.passes[0]) rows.push(thinkRow('첫 묻기 생각 (뒤쪽 2만 자)', r.passes[0].thinking, words));
  const ok = rows.filter(Boolean);
  if (ok.length) L.push('', `| 생각 글 | 길이 | 한글 | ${MARKS.map(([k]) => k).join(' | ')} | 장면 후보 | 초안 | leftover 고민 | 가장 많이 나온 단어 |`, `|---|---|---|${MARKS.map(() => '---').join('|')}|---|---|---|---|`, ...ok);
  return L.join('\n') + '\n';
}
const text = args.map(report).join('\n');
if (out) { fs.writeFileSync(out, text); console.log(`${out}: ${args.length}판`); } else process.stdout.write(text);
