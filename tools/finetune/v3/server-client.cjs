// 이야기 서버에 묻는 도구 (eval-group.cjs가 써요, 2026-11-06). 흘려 받기 글 읽기·연결이 끊기면 한 번 더·120초에서 끊기면 생각 메모로 다시 쓰기.
// eval-server.cjs에도 같은 것이 들어 있어요 (그쪽은 그대로 두었어요).
// 하루 무료 10,000 Neuron을 얼마나 쓰는지: Cloudflare 요금표(2026-10-31)의 백만 토큰당 Neuron (입력, 출력)
// 2026-11-23: Nemotron 3 120B는 Cloudflare가 2026-11-20에 내렸어요 (5028 deprecated). 무료 요금제로 쓸 수 있는 큰 모델 값도 적어 둬요 (요금표 2026-11-18)
const PRICES = { '@cf/nvidia/nemotron-3-120b-a12b': [45455, 136364], '@cf/openai/gpt-oss-120b': [31818, 68182], '@cf/qwen/qwq-32b': [60000, 90909], '@cf/meta/llama-3.3-70b-instruct-fp8-fast': [26668, 204805], '@cf/qwen/qwen3.8-27b': [40909, 290909] };
// 흘려 받기 끝 조각의 usage에 Cloudflare가 센 Neuron이 와요 (2026-11-08 확인: 토큰으로 센 값과 같아요). 있으면 그것을 써요
const neurons = steps => steps.reduce((a, s) => { if (s.neurons != null) return a + s.neurons; const p = PRICES[s.model]; return p && s.in != null ? a + (s.in * p[0] + (s.out || 0) * p[1]) / 1e6 : a; }, 0);
// 한 번 묻기가 쓸 수 있는 큰 값(어림): 입력 토큰 + 출력 토큰. 요금표에 없는 모델은 0 (한도 지키기를 하지 않아요)
const worst = (model, inTok, outTok) => { const p = PRICES[model]; return p ? (inTok * p[0] + outTok * p[1]) / 1e6 : 0; };
// 2026-12-11: 27판 한 판이 9,220 (묶기·이어 생각 두 번·다시 쓰기). 이어 생각 둘째가 5분에 끊겨 값이 0이었을 뿐, 끝까지 갔으면 1만을 넘었어요.
// → budget(이번 실행에 쓸 수 있는 Neuron)을 받으면, 이어 생각은 끝까지(1만 2천 토큰) 가도 budget 안일 때만, 다시 쓰기는 5천 토큰 어림으로 안일 때만 해요
// 2026-12-21: 다시 쓰기도 Qwen은 생각을 끌 수 없어서(low) 1만 1천~1만 2천 토큰을 썼어요 (32판 11,189, 35판 11,741).
// 5천으로 어림해서 그날 합이 1만을 넘었어요 (약 11,100) → 다시 쓰기도 1만 2천으로 어림해요
const CONT_OUT = 12000, RESCUE_OUT = 12000;

// 흘려 받기 글: 답 글(content)과 생각 글(reasoning_content)을 따로 모아요. 쓴 토큰은 마지막 조각(usage)에
function readSSE(raw) {
  let text = '', usage = null, think = 0, reasoning = '', err = '', finish = '';
  for (const line of String(raw).split(/\r?\n/)) {
    const m = line.match(/^data:\s?(.*)$/), d = m && m[1].trim();
    if (!d || d === '[DONE]') continue;
    let j;
    try { j = JSON.parse(d); } catch { continue; }
    if (j.error || j.errors) err = JSON.stringify(j.error || j.errors).slice(0, 300);
    const c = j.choices && j.choices[0], dl = c && (c.delta || c.message);
    if (c && c.finish_reason) finish = c.finish_reason;
    if (dl) { if (typeof dl.content === 'string') text += dl.content; const t = String(dl.reasoning_content || dl.reasoning || ''); think += t.length; reasoning += t; }
    else if (typeof j.response === 'string') text += j.response;
    if (j.usage) usage = j.usage;
  }
  return { text, usage, think, reasoning, err, finish };
}
// 2026-12-23 (사용자가 정함: 시험은 기록을 자세히): 흘려 받기를 조각마다 읽어 첫 글자·생각 시작·답 시작 시각(ms)을 적어요
async function readTimed(r, t0) {
  const rd = r.body.getReader(), dec = new TextDecoder();
  let raw = '', buf = '', first = 0, think = 0, answer = 0;
  for (;;) {
    const { value, done } = await rd.read();
    if (done) break;
    const now = Date.now(), piece = dec.decode(value, { stream: true });
    if (!first) first = now - t0;
    raw += piece;
    if (think && answer) continue;
    buf += piece;
    const lines = buf.split(/\r?\n/);
    buf = lines.pop();
    for (const line of lines) {
      const m = line.match(/^data:\s?(.*)$/);
      if (!m || m[1].trim() === '[DONE]') continue;
      let j;
      try { j = JSON.parse(m[1]); } catch { continue; }
      const c = j.choices && j.choices[0], dl = c && (c.delta || c.message);
      if (!dl) continue;
      if (!think && (dl.reasoning_content || dl.reasoning)) think = now - t0;
      if (!answer && typeof dl.content === 'string' && dl.content.trim()) answer = now - t0;
    }
  }
  raw += dec.decode();
  return { raw, first, think, answer };
}

// api: 서버 주소, token: 열쇠, W: 서버 코드의 _ (clean·broken·parseJSON·MAX_NOTES·MODELS), rescue: 끊기면 생각 메모로 다시 쓰기
// keepThinking (2026-11-11 사용자가 정함, '이어 생각하기'): 120초에서 끊기면 그때까지의 생각 글을 메모로 보내고 생각을 켠 채(같은 effort)
// 다시 물어요 → 요청마다 2분씩 더 생각해요 (2번까지 = 6분까지). 그래도 끊기면 마지막에만 생각 끔으로 써요.
// (생각 끔으로 바로 다시 쓴 이야기는 3편 가운데 1편만 좋았고, 생각을 마친 이야기는 4편 모두 좋았어요)
function client({ api, token, W, rescue = true, keepThinking = 2, budget = Infinity, outMax = 0, once = false }) {
  // once (2026-12-23 사용자가 정함, 40판): 한 번만 물어요. 끊기거나 쓸모없는 답이면 이어 생각·다시 쓰기 없이 그 묻기는 실패예요
  // outMax (2026-12-23, 38판 나눠 쓰기): 서버가 작은 묶기(12단어 이하)에 쓰는 글자 한도(8,000). 한도 어림에 써요
  const CO = outMax || CONT_OUT, RO = outMax || RESCUE_OUT;
  let lastIn = 1345; // 끊겨서 usage가 없을 때 쓰는 어림 (쓰기 요청 입력 토큰)
  let spent = 0; // 이 실행에서 쓴 Neuron (모든 묻기)
  const over = (model, inTok, outTok) => spent + worst(model, inTok, outTok) > budget;
  const stopBudget = (what, extra) => Object.assign(new Error(`하루 무료 한도를 지키려고 ${what} (이번 실행 ${Math.round(spent)} Neuron, 쓸 수 있는 것 ${Math.round(budget)})`), { stop: true, budget: true }, extra);
  // 답 글이 쓸모없는지: 이야기는 서버의 broken, 묶음은 JSON에 groups가 없으면
  const useless = (route, t) => (route === '/group' ? !(((W.groupsOf || W.parseJSON)(t) || {}).groups || []).length : W.broken(t));
  async function postOnce(route, body) {
    const t0 = Date.now();
    const r = await fetch(api + route, { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + token }, body: JSON.stringify(body) });
    if (r.ok && /event-stream/i.test(r.headers.get('content-type') || '')) {
      const tm = await readTimed(r, t0), s = readSSE(tm.raw), u = s.usage || {};
      // 생각 끔(effort none)이면 Nemotron의 답 글이 생각 칸(reasoning)으로 와요 (2026-11-08 확인: content는 비고 reasoning에 이야기 글)
      if (!s.text.trim() && body.effort === 'none' && s.reasoning.trim()) { s.text = s.reasoning; s.reasoning = ''; s.think = 0; }
      if (u.prompt_tokens && !body.notes) lastIn = u.prompt_tokens;
      const step = { step: route === '/group' ? (body.draft ? 'review' : 'group') : route === '/fix' ? 'fix' : 'write', model: body.model || W.MODELS[0], effort: body.effort, ms: Date.now() - t0, think: s.think, ...(u.neurons != null ? { neurons: u.neurons } : {}),
        in: u.prompt_tokens ?? (body.notes ? lastIn + Math.round(body.notes.length / 3.2) : lastIn), out: u.completion_tokens ?? Math.round(s.think / 3.2 + s.text.length / 1.5), ...(s.usage ? {} : { est: true }),
        // 자세한 기록 (12-23): 첫 글자·생각 시작·답 시작(ms), 끝난 까닭(stop 다 씀·length 글자 한도), 답 글 길이, Cloudflare가 준 usage 그대로
        first: tm.first, thinkAt: tm.think || null, answerAt: tm.answer || null, finish: s.finish || null, answer: s.text.length, usage: s.usage || null };
      spent += neurons([step]);
      if (!s.text.trim()) throw Object.assign(new Error(`흘려 받은 답이 비었어요${s.err ? ': ' + s.err : ''} (생각 글 ${s.think}자, ${(step.ms / 1000).toFixed(0)}초)`), { server: true, cut: true, reasoning: s.reasoning, step });
      return { text: route === '/group' ? s.text.trim() : W.clean(s.text), stream: true, reasoning: s.reasoning, steps: [step] };
    }
    const j = await r.json().catch(() => ({}));
    if (r.status === 429) throw Object.assign(new Error('하루 무료 한도: ' + String(j.error || '').slice(0, 160)), { stop: true });
    if (!r.ok) throw Object.assign(new Error(`서버 ${r.status}: ${String(j.error || '').slice(0, 300)}`), { server: true });
    return j;
  }
  // 연결이 끊긴 것만 한 번 더 (서버가 준 오류·하루 한도는 그대로)
  async function post(route, body) {
    try { return await postOnce(route, body); } catch (e) { if (e.stop || e.server) throw e; return postOnce(route, body); }
  }
  async function again(route, body, reasoning, before) {
    let notes = String(reasoning || '').trim().slice(-W.MAX_NOTES).trim(), steps = before.slice();
    if (!notes) throw Object.assign(new Error('끊긴 흘려 받기에 생각 글도 없어요'), { server: true, steps });
    const model = body.model || W.MODELS[0], inOf = () => lastIn + Math.round(notes.length / 3.2);
    // 이어 생각하기: 생각을 켠 채 메모를 주고 다시 (끊기면 새 생각 글을 메모 뒤에 이어 붙여요)
    if (body.effort && body.effort !== 'none') {
      for (let k = 1; k <= keepThinking; k++) {
        // 이어 생각을 끝까지 가고 그 뒤 다시 쓰기까지 해도 budget 안일 때만 해요. 아니면 바로 다시 쓰기로
        // (2026-12-18: 34판 시험에서 묶기와 이어 생각이 둘 다 1만 2천 토큰을 생각에만 쓰고, 다시 쓰기는 한도 때문에 못 해서 0편이었어요)
        if (over(model, inOf(), CO) || spent + worst(model, inOf(), CO) + worst(model, inOf(), RO) > budget) break;
        try {
          const x = await post(route, { ...body, notes });
          if (!useless(route, x.text)) return { ...x, rescued: true, continued: k, notes, steps: [...steps, ...x.steps.map(s => ({ ...s, step: 'continue' + k }))] };
          steps = [...steps, ...x.steps.map(s => ({ ...s, step: 'continue' + k }))];
          notes = (notes + '\n\n' + String(x.reasoning || '')).trim().slice(-W.MAX_NOTES).trim();
        } catch (e) {
          if (e.stop || !e.cut) throw Object.assign(e, { steps: [...steps, ...(e.step ? [{ ...e.step, step: 'continue' + k }] : [])], notes });
          steps = [...steps, { ...e.step, step: 'continue' + k }];
          notes = (notes + '\n\n' + String(e.reasoning || '')).trim().slice(-W.MAX_NOTES).trim();
        }
      }
    }
    // 마지막: 생각 끔으로 메모대로 써요 (답이 꼭 오게)
    if (over(model, inOf(), RO)) throw stopBudget('메모로 다시 쓰기를 하지 않았어요', { steps, notes });
    try {
      const x = await post(route, { ...body, effort: 'none', notes });
      return { ...x, rescued: true, continued: 0, notes, steps: [...steps, ...x.steps.map(s => ({ ...s, step: 'rescue' }))] };
    } catch (e) {
      throw Object.assign(e, { message: '생각 메모로 다시 썼지만 ' + e.message, steps: [...steps, ...(e.step ? [{ ...e.step, step: 'rescue' }] : [])], rescueThinking: e.reasoning, notes, step: undefined });
    }
  }
  // 묻기: 120초에서 끊기거나(답 없음) 답이 쓸모없으면, rescue면 모은 생각 글로 생각 끔 다시 쓰기 / 아니면 한 번 더
  async function ask(route, body) {
    // 2026-12-21: 묶기가 답 없이 끝나면 다시 쓰기가 있어야 답이 와요 → 둘 다 budget 안일 때만 시작해요 (아니면 Neuron만 쓰고 0편)
    const m0 = body.model || W.MODELS[0];
    // 나눠 쓰기(outMax)면 한 번이 작아서, 묶기 한 번만 들어가면 시작해요 (다시 쓰기는 그때 남은 양으로 따져요)
    if (spent + worst(m0, lastIn, CO) + (rescue && route !== '/fix' && !outMax ? worst(m0, lastIn, RO) : 0) > budget) throw stopBudget('묻지 않았어요');
    let r;
    try { r = await post(route, body); } catch (e) {
      if (once || !(rescue && e.cut && route !== '/fix')) throw e;
      return again(route, body, e.reasoning, [e.step]);
    }
    if (!r.stream || !useless(route, r.text)) return r;
    if (once) throw Object.assign(new Error('한 번 물어 쓸 수 있는 답을 받지 못했어요 (다시 묻지 않아요)'), { server: true, steps: r.steps, reasoning: r.reasoning, text: r.text });
    if (rescue && route !== '/fix') return again(route, body, r.reasoning, r.steps);
    const x = await post(route, body);
    return { ...x, steps: [...r.steps, ...x.steps.map(s => ({ ...s, step: s.step + '-again' }))] };
  }
  return { ask, post };
}

module.exports = { readSSE, client, neurons, worst, PRICES };
