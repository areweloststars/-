// 쓰기: node tools/story-lab/why-redraft.cjs <판>... (docs/story-results/runs/<판>.json의 첫 묻기 생각 글을 읽어요, 2026-12-23)
// 생각 글에서 '다시 쓴 까닭'을 찾아요: 새 초안('1.'로 시작하는 목록) 바로 앞 300자가 무엇을 문제 삼았는지 셉니다
const fs = require('fs');
const CATS = [
  ['까닭(왜) 규칙', /\bwhy\b|cause|causal|reason|because|lead(s)? to/i],
  ['자연스러움·억지', /awkward|forced|unnatural|odd|weird|strange|feels (a bit )?off|not natural/i],
  ['낱말 짝(꾸밈·연어)', /collocat|pair|modif|go(es)? with|dictionary|common (pair|phrase|usage)/i],
  ['날짜·때 규칙', /\bdate|\bday\b|\btime\b|schedul|deadline/i],
  ['군더더기·되풀이', /redundan|repeat|unnecessary|extra sentence|filler/i],
  ['문장 수·길이', /too long|sentence count|\b(6|7|8|9|10) sentences|length|too short/i],
  ['묶음 바꾸기', /regroup|swap|leftover|don't fit|doesn't fit|fit together|another group/i],
  ['대사', /dialog|quote|said|says|''/i],
];
const runs = process.argv.slice(2);
const tot = Object.fromEntries(CATS.map(([k]) => [k, 0]));
let allTrig = 0, ex = [];
for (const n of runs) {
  const r = JSON.parse(fs.readFileSync(`docs/story-results/runs/${n}.json`, 'utf8'));
  // 12-24부터: 조각마다 생각 글 전체(parts·failedParts, 답 없는 조각도)를 읽어요. 그 전 판은 첫 묻기의 뒤쪽 2만 자(passes[0].thinking)
  const pieces = [...(r.parts || []), ...(r.failedParts || [])].map(p => String(p.thinking || '')).filter(Boolean);
  const t = pieces.length ? pieces.join('\n\n') : String((r.passes && r.passes[0] && r.passes[0].thinking) || '');
  const idx = []; const re = /\n\s*1\.\s/g; let m; while ((m = re.exec(t))) idx.push(m.index);
  const c = Object.fromEntries(CATS.map(([k]) => [k, 0]));
  for (const i of idx) { const w = t.slice(Math.max(0, i - 300), i); for (const [k, rx] of CATS) if (rx.test(w)) c[k]++; if (ex.length < 40) ex.push([n, w.replace(/\s+/g, ' ').slice(-170)]); }
  // 줄 나누기: 한글 초안 줄 / 점검 줄 / 새 생각 줄 / 망설임 줄
  const lines = t.split('\n'); let draft = 0, check = 0, idea = 0, hes = 0;
  for (const l of lines) { const L = l.length; if (/[\uac00-\ud7a3]{4}/.test(l) && /^\s*(\d+\.|-|\()/.test(l)) draft += L; else if (/✓|✗|check|rule|규칙|점검|\?\s*$/i.test(l)) check += L; else if (/scene|idea|what about|option|another|instead|alternative/i.test(l)) idea += L; else if (/^\s*(hmm|wait|actually|but|let me|ok|okay|so)\b/i.test(l)) hes += L; }
  const T = t.length || 1;
  console.log(`${n.padEnd(10)} 초안 ${idx.length} | 글자 비율: 한글 초안 ${Math.round(100*draft/T)}% · 점검 ${Math.round(100*check/T)}% · 새 장면·대안 ${Math.round(100*idea/T)}% · 망설임 ${Math.round(100*hes/T)}% | ` + CATS.map(([k]) => `${k} ${c[k]}`).join(', '));
  for (const [k] of CATS) tot[k] += c[k]; allTrig += idx.length;
}
console.log('\n모두 초안', allTrig, '| 다시 쓴 까닭(앞 300자에 나온 것):', Object.entries(tot).sort((a,b)=>b[1]-a[1]).map(([k,v]) => `${k} ${v} (${Math.round(100*v/allTrig)}%)`).join(', '));
console.log('\n--- 보기 (초안 바로 앞) ---'); for (const [n, w] of ex.filter((_, i) => i % 5 === 0).slice(0, 8)) console.log(n, '|', w);
