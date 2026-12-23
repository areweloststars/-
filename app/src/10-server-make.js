/* ================= 이야기 서버로 만들기: 묶음은 사람이 골라요 (2026-11-16 사용자가 정함) =================
   AI는 자연스러운 묶음을 스스로 가려내지 못했어요 (가려내기 시험 4/11, 3/13). 그래서:
   1) 이야기 서버(/group, 4개씩, story: 묶음마다 이야기 한 편)를 SV_ROUNDS번 불러 후보를 모아요.
   2) 사용자가 후보마다 이야기 전체를 읽고 고르면, 그 이야기 그대로 에피소드가 돼요 (읽은 것과 게임에 들어가는 것이 같아요).
      2026-11-17 사용자: "4개 단어를 모두 넣은 하나의 스토리를 볼 수 없어서 … 검토할 수 없다" → 서버 20판 story.
   3) 고르지 않은 단어는 이야기 없이 단어 미션으로만 넣어요.
   서버로는 단어 글자(영어·뜻·품사)와 서버가 쓴 글(장면·생각 메모)만 보내요. 사진은 보내지 않아요.
   서버 주소·열쇠는 이 기기에만 저장해요 (localStorage 'wg-srv'). 저장소·사이트 파일에는 없어요. */
// 2026-11-25: 이야기 모델이 Qwen 3.8 27B(생각이 길고 한 번에 2,400 Neuron쯤)로 바뀌어 처음에는 2번만 써요 (하루 무료 한도 10,000). '후보 더 만들기'로 더 써요
// 2026-12-23 사용자가 정함 (서버 38판): 한 번 누르면 1판만, 단어 8개쯤씩 나눠 묻기(한 번에 이야기 1~2편, 5분 벽 피하기), 생각 low,
// 그날(한국 오전 9시부터) 이 기기에서 쓴 Neuron을 세다가 다음 묻기가 하루 무료 한도(10,000, 여유 500)를 넘을 수 있으면 묻지 않고 멈춰요
const SV_KEY = 'wg-srv', SV_ROUNDS = 1, SV_KEEP = 2, SV_NOTES = 20000, SV_CHUNK = 8, SV_EFFORT = 'low';
// 2026-12-23 사용자가 정함 (서버 40판): 조각마다 한 번만 물어 답까지 받아요 (이어 생각·메모로 다시 쓰기 없음). 답이 안 오면 그 조각은 건너뛰어요
const SV_ONCE = true;
const SV_DAY_KEY = 'wg-srv-day', SV_DAY_LIMIT = 9500, SV_WORST = 3600; // 한 번의 최악 값: 글자 1만 2천 × Qwen 290,909/백만 + 입력
const SRV = { cands: [], picked: new Set(), rows: null, form: false, note: '', neurons: 0 };
// 그날 쓴 양: 한국 오전 9시 = UTC 0시라서 UTC 날짜로 하루를 나눠요. 이 기기에서 쓴 것만 세요
function svDay() {
  const day = new Date().toISOString().slice(0, 10);
  try { const d = JSON.parse(localStorage.getItem(SV_DAY_KEY) || 'null'); if (d && d.day === day && Number.isFinite(+d.neurons)) return { day, neurons: +d.neurons }; } catch (e) { /* 새로 */ }
  return { day, neurons: 0 };
}
function svDayAdd(n) { const d = svDay(); d.neurons += +n || 0; try { localStorage.setItem(SV_DAY_KEY, JSON.stringify(d)); } catch (e) { /* 저장 못 해도 이번 화면에서는 SRV로 세요 */ } }
// 흘려 받기 끝의 usage: Cloudflare가 센 neurons가 오면 그것, 없으면 토큰으로 어림 (Qwen 3.8 값). 5분에 끊긴 단계는 usage가 없고 값도 0이에요
const svNeurons = u => (!u ? 0 : u.neurons != null ? +u.neurons || 0 : ((+u.prompt_tokens || 0) * 40909 + (+u.completion_tokens || 0) * 290909) / 1e6);
function svConf() {
  try { const c = JSON.parse(localStorage.getItem(SV_KEY) || 'null'); return c && typeof c.api === 'string' && typeof c.token === 'string' && c.api && c.token ? c : null; } catch (e) { return null; }
}
// 주소는 https만 (끝의 /는 떼요). 잘못됐으면 까닭 글
function svSave(api, token) {
  api = String(api || '').trim().replace(/\/+$/, ''); token = String(token || '').trim();
  if (api && !/^https?:\/\//i.test(api)) api = 'https://' + api;
  let u = null; try { u = new URL(api); } catch (e) { /* 아래에서 */ }
  if (!u || u.protocol !== 'https:') return '서버 주소가 맞지 않아요. https://로 시작하는 주소를 넣어 주세요.';
  if (token.length < 8 || /\s/.test(token)) return '서버 열쇠가 맞지 않아요.';
  try { localStorage.setItem(SV_KEY, JSON.stringify({ api: u.origin + u.pathname.replace(/\/+$/, ''), token })); } catch (e) { return '이 기기에 저장하지 못했어요 (저장 공간).'; }
  return '';
}
// 흘려 받기 글: 답 글(content)·생각 글(reasoning)·쓴 양(usage)
function svSSE(raw) {
  let text = '', reasoning = '', usage = null, err = '';
  for (const line of String(raw).split(/\r?\n/)) {
    const m = line.match(/^data:\s?(.*)$/), d = m && m[1].trim();
    if (!d || d === '[DONE]') continue;
    let j; try { j = JSON.parse(d); } catch (e) { continue; }
    if (j.error || j.errors) err = JSON.stringify(j.error || j.errors).slice(0, 200);
    const c = j.choices && j.choices[0], dl = c && (c.delta || c.message);
    if (dl) { if (typeof dl.content === 'string') text += dl.content; reasoning += String(dl.reasoning_content || dl.reasoning || ''); }
    else if (typeof j.response === 'string') text += j.response;
    if (j.usage) usage = j.usage;
  }
  return { text, reasoning, usage, err };
}
function svJSON(t) {
  const s = String(t || ''), a = s.indexOf('{'), b = s.lastIndexOf('}');
  if (a < 0 || b <= a) return null;
  const body = s.slice(a, b + 1);
  for (const c of [body, body.replace(/,\s*([}\]])/g, '$1')]) { try { return JSON.parse(c); } catch (e) { /* 다음 */ } }
  return null;
}
// 답이 쓸모없는지: groups가 없으면
const svUseless = (route, t) => !(((svJSON(t) || {}).groups) || []).length;
// 한 번 묻기. 답이 비면(120초에서 끊김) cut 오류에 그때까지의 생각 글을 실어요
async function svPost(route, body, signal) {
  const c = svConf(); if (!c) throw { text: '이야기 서버 주소와 열쇠를 먼저 넣어 주세요.' };
  const used = svDay().neurons;
  if (used + SV_WORST > SV_DAY_LIMIT) throw { stop: true, text: `오늘 이야기 서버 무료 한도에 거의 닿아서 멈췄어요 (오늘 이 기기에서 쓴 양 약 ${Math.round(used).toLocaleString()} / 10,000). 내일 오전 9시 뒤에 이어서 해 주세요.` };
  let r;
  try { r = await fetch(c.api + route, { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + c.token }, body: JSON.stringify(body), signal }); }
  catch (e) { if (signal && signal.aborted) throw { code: 'cancelled' }; throw { net: true, text: '이야기 서버에 연결하지 못했어요. 인터넷과 서버 주소를 확인해 주세요.' }; }
  if (r.ok && /event-stream/i.test(r.headers.get('content-type') || '')) {
    let raw = ''; try { raw = await r.text(); } catch (e) { if (signal && signal.aborted) throw { code: 'cancelled' }; }
    const s = svSSE(raw);
    if (s.usage) { const n = svNeurons(s.usage); SRV.neurons += n; svDayAdd(n); }
    // 생각 끔이면 Nemotron의 답 글이 생각 칸으로 와요
    if (!s.text.trim() && body.effort === 'none' && s.reasoning.trim()) { s.text = s.reasoning; s.reasoning = ''; }
    if (!s.text.trim()) throw { cut: true, reasoning: s.reasoning, text: '이야기 서버의 답이 중간에 끊겼어요.' };
    return { text: s.text.trim(), reasoning: s.reasoning };
  }
  const j = await r.json().catch(() => ({}));
  if (r.status === 429) throw { stop: true, text: '오늘 이야기 서버의 무료 한도를 다 썼어요. 내일 오전 9시 뒤에 다시 해 주세요.' };
  if (r.status === 401 || r.status === 403) throw { text: '이야기 서버가 열쇠를 받아 주지 않았어요. 서버 주소와 열쇠를 다시 넣어 주세요.', auth: true };
  if (!r.ok) throw { text: `이야기 서버 오류 (${r.status}): ${String(j.error || '').slice(0, 120)}` };
  return { text: String(j.text || ''), reasoning: '' };
}
// 묻기: SV_ONCE(40판, 지금)면 한 번만 물어요 — 끊기거나 쓸모없는 답이면 그 조각은 건너뛰어요 (part).
// SV_ONCE가 아니면(옛 방식) 이어 생각하기: 끊기면 그때까지의 생각 글을 메모로 주고 생각을 켠 채 SV_KEEP번까지, 그래도 끊기면 생각 끔으로 메모대로
async function svAsk(route, body, signal) {
  if (SV_ONCE) {
    let x;
    try { x = await svPost(route, body, signal); } catch (e) { if (e && e.cut) throw { text: '이야기 서버가 5분 안에 답을 끝내지 못했어요.', part: true }; throw e; }
    if (svUseless(route, x.text)) throw { text: '이야기 서버가 쓸 수 있는 답을 주지 않았어요.', part: true };
    return x;
  }
  let notes = '';
  const add = t => { notes = (notes + '\n\n' + String(t || '')).trim().slice(-SV_NOTES).trim(); };
  for (let k = 0; k <= SV_KEEP + 1; k++) {
    const last = k === SV_KEEP + 1;
    if (k && !notes) throw { text: '이야기 서버의 답이 끊겼고 이어 쓸 생각 글도 없어요.' };
    try {
      const x = await svPost(route, { ...body, ...(k ? { notes } : {}), ...(last ? { effort: 'none' } : {}) }, signal);
      if (!svUseless(route, x.text)) return x;
      if (last) throw { text: '이야기 서버가 쓸 수 있는 답을 주지 않았어요.' };
      add(x.reasoning || x.text);
    } catch (e) {
      if (!e || !e.cut || last) throw e;
      add(e.reasoning);
    }
  }
}
const svWordsOf = rows0 => rows0.map(r => [r.en, r.ko, r.pos]);
const SV_FOREIGN = /[A-Za-z\u00C0-\u024F\u0370-\u03FF\u0400-\u04FF\u3040-\u30FF\u3400-\u4DBF\u4E00-\u9FFF]/;
// 답의 묶음 읽기: 이 단어장 단어만, 한 묶음에 4~5개, 이야기(story)에 단어가 모두 들어간 것만 후보로.
// 이야기 줄에는 앱이 {영어|뜻 말} 표시를 붙여요 (svRetag). rows: 영어 → {en, ko, pos}
function svReadGroups(j, byLow, rows) {
  const out = [], str = (v, n) => String(v == null ? '' : v).replace(/[{}|<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, n);
  for (const g of (j && Array.isArray(j.groups) ? j.groups : [])) {
    const ws = [], seen = new Set();
    for (const x of (g && Array.isArray(g.words) ? g.words : [])) {
      const en = byLow[String((x && (x.word != null ? x.word : x)) || '').trim().toLowerCase()];
      if (en && !seen.has(en)) { seen.add(en); ws.push(en); }
    }
    const scene = str(g && g.scene, 200), title = str(g && g.title, 24);
    const story = (g && Array.isArray(g.story) ? g.story : []).filter(l => typeof l === 'string').map(l => str(l, MK_LINE_MAX)).filter(Boolean).slice(0, 10);
    if (ws.length < 4 || ws.length > 5 || story.length < ws.length + 1) continue;
    // 영어나 다른 나라 글자(한자·가나 등)가 섞인 이야기는 빼요 (20판 후보에 'sorriso'가 섞인 일이 있었어요)
    if (story.some(l => SV_FOREIGN.test(l))) continue;
    const lines = svRetag(ws.map(w => [w, rows[w].ko, rows[w].pos]), story);
    if (!ws.every(w => lines.some(l => l.includes('{' + w + '|')))) continue;
    out.push({ scene, title: title || scene.slice(0, 20), lines, words: ws });
  }
  return out;
}
const svKeyOf = g => g.words.map(w => w.toLowerCase()).sort().join(',');
const svShuffle = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
// 후보 묶음 모으기 (rounds번). 단어가 40개를 넘으면 40개씩 나눠 물어요 (서버 /group은 6~40개)
async function svCollect(rounds) {
  const nm = $('#mkname'); if (nm) MK.name = nm.value;
  const rows0 = mkValidRows();
  if (rows0.length < 6 || rows0.length > MK_MAX) { MK.err = rows0.length < 6 ? '이야기 서버로 묶으려면 단어가 6개 이상 필요해요.' : `${MK_MAX}단어까지만 만들 수 있어요.`; renderMake(); return; }
  if (!svConf()) { SRV.form = true; renderMake(); return; }
  const fresh = !SRV.rows || SRV.rows.map(r => r.en + '|' + r.ko).join('\n') !== rows0.map(r => r.en + '|' + r.ko).join('\n');
  if (fresh) { SRV.cands = []; SRV.picked = new Set(); SRV.neurons = 0; }
  SRV.rows = rows0; SRV.note = '';
  const byLow = Object.create(null), rows = Object.create(null); for (const r of rows0) { byLow[r.en.toLowerCase()] = r.en; rows[r.en] = r; }
  const ctl = MK.ctl = new AbortController();
  MK.err = ''; MK.fail = false; MK.log = []; MK.step = 'making'; MK.sv = 'group'; renderMake();
  const have = new Set(SRV.cands.map(svKeyOf));
  try {
    wakeHold('make');
    for (let k = 0; k < rounds; k++) {
      const li = mkLog(`이야기 후보 쓰는 중 (${k + 1}/${rounds})`);
      try {
        const list = svShuffle(svWordsOf(rows0)), parts = [];
        // 8단어쯤씩 고르게 나눠요 (n = round(개수/8)이라 조각은 6단어 이상, 서버 /group은 6~40개)
        const n = Math.max(1, Math.round(list.length / SV_CHUNK)); for (let i = 0; i < n; i++) parts.push(list.slice(Math.round(i * list.length / n), Math.round((i + 1) * list.length / n)));
        let got = 0, miss = 0;
        for (const part of parts) {
          if (part.length < 6) continue;
          // 한 조각이 답을 못 받아도(5분에 끊김·쓸모없는 답) 다른 조각은 계속 물어요. 멈춤·하루 한도·열쇠·연결 오류는 그대로 멈춰요
          let x;
          try { x = await svAsk('/group', { words: part, effort: SV_EFFORT, stream: true, size: 4, story: true }, ctl.signal); }
          catch (e) { if (e && e.part) { miss++; continue; } throw e; }
          for (const g of svReadGroups(svJSON(x.text), byLow, rows)) { const key = svKeyOf(g); if (!have.has(key)) { have.add(key); SRV.cands.push(g); got++; } }
        }
        mkLogSet(li, got ? 'ok' : 'warn', `이야기 후보 ${k + 1}/${rounds}: 새 후보 ${got}개${miss ? ` (답을 못 받은 조각 ${miss}개)` : ''}`);
      } catch (e) {
        if (e && (e.code === 'cancelled' || e.stop || e.auth || e.net)) { mkLogSet(li, 'warn', `이야기 후보 ${k + 1}/${rounds}: 멈췄어요`); throw e; }
        mkLogSet(li, 'warn', `이야기 후보 ${k + 1}/${rounds}: 이번에는 받지 못했어요`);
      }
    }
    if (!SRV.cands.length) throw { text: '이야기 서버가 쓸 수 있는 이야기 후보를 주지 않았어요. 잠시 뒤에 다시 해 주세요.' };
    MK.step = 'srvpick';
  } catch (e) {
    const why = e && e.code === 'cancelled' ? '만들기를 멈췄어요.' : (e && e.text) || '이야기 서버에서 오류가 났어요.';
    if (e && e.auth) SRV.form = true;
    // 받은 후보가 있으면 그것으로 고르게 해요
    if (SRV.cands.length && !(e && e.auth)) { MK.step = 'srvpick'; SRV.note = why + ' 지금까지 받은 후보를 보여 드려요.'; }
    else { MK.step = 'review'; MK.err = why; }
  } finally { wakeFree('make'); MK.sv = ''; }
  if ($('#make').hidden && MK.step === 'srvpick') toast('이야기 후보가 준비됐어요. ‘새 단어장 만들기’에서 골라 주세요');
  if (!$('#make').hidden) renderMake();
}
// 고른 묶음과 단어가 겹치는 후보는 함께 고를 수 없어요
function svClash(i) {
  const mine = new Set(SRV.cands[i].words);
  for (const j of SRV.picked) if (j !== i && SRV.cands[j].words.some(w => mine.has(w))) return true;
  return false;
}
function svCountText() {
  const used = new Set(); for (const i of SRV.picked) SRV.cands[i].words.forEach(w => used.add(w));
  const all = (SRV.rows || []).length;
  return SRV.picked.size ? `고른 이야기 ${SRV.picked.size}편 · 단어 ${used.size}개 · 이야기 없이 넣는 단어 ${all - used.size}개` : '마음에 드는 이야기를 눌러서 골라 주세요';
}
// 이야기 줄을 화면 글로: {영어|뜻 말} → 뜻 말에 표시 + 영어 단어
const svLineHTML = l => esc(l).replace(/\{([^{|}]+)\|([^{|}]+)\}/g, '<mark class="svmark">$2<small>$1</small></mark>');
function svPickHTML() {
  const cards = SRV.cands.map((g, i) => {
    const on = SRV.picked.has(i), off = !on && svClash(i);
    return `<button type="button" class="svcand${on ? ' on' : ''}${off ? ' off' : ''}" data-mk="svtog" data-i="${i}" aria-pressed="${on}"${off ? ' disabled' : ''}>
      <b class="svscene">${on ? '✔ ' : ''}${esc(g.title)}</b>
      <span class="svstory">${g.lines.map(l => `<span>${svLineHTML(l)}</span>`).join('')}</span>
      ${off ? '<small class="svoff">고른 이야기와 단어가 겹쳐요</small>' : ''}</button>`;
  }).join('');
  return `${SRV.note ? `<p class="mknote">${esc(SRV.note)}</p>` : ''}
    <p class="mksmall">이야기를 끝까지 읽고, <b>말이 되고 · 단어가 자연스럽게 쓰였고 · 문장이 앞뒤로 이어지는 이야기</b>만 눌러서 골라 주세요. 고른 이야기가 그대로 게임에 들어가요. 고르지 않은 단어는 이야기 없이 단어 미션으로 넣어요.</p>
    <div class="svcands">${cards}</div>
    <p class="mkcount" id="svcount">${esc(svCountText())}</p>
    <button type="button" class="startbtn" data-mk="svmake"${SRV.picked.size ? '' : ' disabled'}>${ICON.play}고른 이야기로 게임 만들기</button>
    <button type="button" class="btn" data-mk="svmore">후보 더 만들기 (1번 더)</button>
    <button type="button" class="linkbtn" data-mk="svback">단어 고치러 돌아가기</button>
    ${svDay().neurons ? `<p class="mksmall">오늘 무료 한도에서 이 기기가 쓴 양: 약 ${Math.round(svDay().neurons).toLocaleString()} / 10,000</p>` : ''}`;
}
// 확인 화면의 이야기 서버 칸: 주소·열쇠를 넣지 않았으면 넣는 칸, 넣었으면 시작 단추
function svReviewHTML() {
  if (MK.redo) return '';
  const c = svConf(), n = mkValidRows().length, ok = n >= 6 && n <= MK_MAX;
  if (!c || SRV.form) return `<div class="mknote svbox"><b>이야기 서버로 만들기</b> (이야기를 읽고 직접 골라요)<br><small>서버 주소와 열쇠는 이 기기에만 저장해요. 서버로는 단어 글자(영어·뜻·품사)만 보내고, 사진은 보내지 않아요.</small>
    <label class="mklab">서버 주소<input id="svapi" value="${esc(c ? c.api : '')}" placeholder="https://…" autocapitalize="off" autocorrect="off" spellcheck="false"></label>
    <label class="mklab">서버 열쇠<input id="svtok" type="password" value="" placeholder="${c ? '바꾸려면 새 열쇠를 넣어요' : '열쇠'}" autocomplete="off"></label>
    <button type="button" class="btn" data-mk="svsave">이 기기에 저장</button>${c ? ' <button type="button" class="linkbtn" data-mk="svcancel">닫기</button>' : ''}</div>`;
  return `<div class="mknote svbox"><b>이야기 서버로 만들기</b> (이야기를 읽고 직접 골라요)<br><small>서버가 단어를 8개쯤씩 나눠, 4개씩 묶은 이야기 후보를 써요 (한 번 누르면 10~20분쯤 걸려요. 이 화면을 열어 두세요). 조각마다 한 번만 묻고, 답을 못 받은 조각은 건너뛰어요. 오늘 무료 한도에 닿으면 묻지 않고 멈춰요. 이야기를 읽고 마음에 드는 것만 고르면 그대로 게임에 들어가요. 서버로는 단어 글자만 보내요.</small><br>
    <button type="button" class="btn good" data-mk="svgo"${ok ? '' : ' disabled'}>${ICON.play}이야기 후보 만들기</button>
    ${SRV.cands.length && SRV.rows ? '<button type="button" class="btn" data-mk="svshow">받아 둔 후보 보기</button>' : ''}
    <button type="button" class="linkbtn" data-mk="svedit">서버 주소·열쇠 바꾸기</button></div>`;
}
// 표시 붙이기: 서버 plain 꼴은 {영어|뜻} 표시 없이 와요. 표시가 없는 줄에서 aiMark로 뜻 자리를 찾아 붙여요 (가운데 줄 먼저, 한 줄에 단어 하나)
function svRetag(words, lines) {
  const TAG = /\{([^{|}]+)\|([^{|}]+)\}/g, out = lines.slice();
  const pref = [...out.keys()].slice(1, -1).concat(out.length > 1 ? [0, out.length - 1] : [0]);
  const need = words.filter(([en]) => !out.some(l => [...l.matchAll(TAG)].some(m => m[1].trim().toLowerCase() === en.toLowerCase())))
    .map(([en, ko, pos]) => {
      const lex = stLex(en, { en, ko, pos }, SF[0]), cand = [];
      for (const i of pref) { if (/\{[^{|}]+\|[^{|}]+\}/.test(out[i])) continue; const m = aiMark(out[i], en, lex, ko); if (m) cand.push([i, m]); }
      return { en, cand };
    }).sort((a, b) => a.cand.length - b.cand.length);
  let best = [], cur = [];
  const used = new Set();
  const go = k => {
    if (cur.length + (need.length - k) <= best.length) return;
    if (k === need.length) { best = cur.slice(); return; }
    for (const [i, m] of need[k].cand) if (!used.has(i)) { used.add(i); cur.push([need[k].en, i, m]); go(k + 1); cur.pop(); used.delete(i); }
    go(k + 1);
  };
  go(0);
  for (const [, i, m] of best) out[i] = m;
  return out;
}
// 고른 이야기로 단어장 만들기: 고른 후보의 이야기가 그대로 에피소드, 고르지 않은 단어는 이야기 없이 (서버를 더 부르지 않아요)
async function svMake() {
  const rows0 = SRV.rows || [], picks = [...SRV.picked].sort((a, b) => a - b).map(i => SRV.cands[i]);
  if (!picks.length) return;
  const rows = Object.create(null); for (const r of rows0) rows[r.en] = r;
  const id = 'u' + Date.now().toString(36);
  MK.err = ''; MK.fail = false; MK.saveNote = ''; MK.aiNote = ''; MK.aiDiag = null; MK.aiEnv = ''; mkPicN = 0;
  const deck = { v: 1, id, name: mkCleanKo(MK.name) || `새 단어장 ${new Date().getMonth() + 1}/${new Date().getDate()}`, created: Date.now(), updated: Date.now(), source: MK.images.length ? 'photo' : 'text', words: {}, scenes: [], panels: {} };
  const used = new Set();
  let n = 0, done = 0;
  const push = (title, ws, res) => {
    const key = `${id}-e${++n}`, out = mkEpisode(key, title, ws, rows, res);
    deck.scenes.push(out.scene); Object.assign(deck.words, out.words); deck.panels[key] = out.specs;
  };
  try {
    for (const g of picks) {
      const ws = g.words.filter(w => rows[w] && !used.has(w));
      if (ws.length !== g.words.length) continue;
      ws.forEach(w => used.add(w));
      push(g.title, ws, { lines: g.lines, words: {} }); done++;
    }
    const rest = rows0.map(r => r.en).filter(w => !used.has(w));
    mkChunk(rest).forEach((ws, i) => push(`단어 미션 ${i + 1}`, ws, null));
    deck.scenes = deck.scenes.filter(sc => sc.words.length);
    if (!deck.scenes.length) throw { code: 'empty_completion' };
    const saved = await DeckStore.put(deck);
    MK.aiNote = `고른 이야기 ${done}편이 들어갔어요.${rest.length ? ` 단어 ${rest.length}개는 이야기 없이 넣었어요.` : ''}`;
    MK.saveNote = saved.cloud ? '내 Claude 계정에도 저장했어요. 다른 기기에서 이 앱을 열어도 보여요.' : saved.local ? '이 기기에 저장했어요.' : '저장 공간이 없어 이번 방문 동안만 쓸 수 있어요.';
    MK.deck = deck; MK.step = 'done'; MK.images.forEach(im => URL.revokeObjectURL(im.url)); MK.images = []; MK.rows = []; MK.name = ''; MK.paste = ''; MK.note = '';
    SRV.cands = []; SRV.picked = new Set(); SRV.rows = null;
    Sound.play('project'); voiceWarm();
  } catch (e) {
    MK.step = 'srvpick'; SRV.note = (e && e.text) || mkErrText(e) || '만들지 못했어요.';
  }
  if (!$('#make').hidden) renderMake();
}
// 만들기 화면의 이야기 서버 단추들
function svClick(a, b) {
  if (a === 'svsave') {
    const cur = svConf(), api = ($('#svapi') || {}).value, tok = ($('#svtok') || {}).value || (cur ? cur.token : '');
    const nm = $('#mkname'); if (nm) MK.name = nm.value;
    const err = svSave(api, tok);
    if (err) { toast(err); return; }
    SRV.form = false; MK.err = ''; toast('이 기기에 저장했어요'); renderMake();
  }
  else if (a === 'svedit' || a === 'svcancel') { const nm = $('#mkname'); if (nm) MK.name = nm.value; SRV.form = a === 'svedit'; renderMake(); }
  else if (a === 'svgo') { if (MK.benchCtl) { toast('AI 진단 중이에요. 끝난 뒤에 해 주세요'); return; } svCollect(SV_ROUNDS); }
  else if (a === 'svmore') svCollect(1);
  else if (a === 'svshow') { MK.err = ''; MK.step = 'srvpick'; renderMake(); }
  else if (a === 'svback') { MK.step = 'review'; renderMake(); }
  else if (a === 'svtog') {
    const i = +b.dataset.i; if (!SRV.cands[i]) return;
    if (SRV.picked.has(i)) SRV.picked.delete(i); else if (!svClash(i)) SRV.picked.add(i);
    const y = window.scrollY; renderMake(); window.scrollTo(0, y);
  }
  else if (a === 'svmake') svMake();
}
