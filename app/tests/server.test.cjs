// 이야기 서버(server/story-worker/worker.mjs): 가짜 AI로 문지기(열쇠·사이트·크기·칸)와 답 읽기를 시험해요.
// 서버는 단어 글자만 받아요. 사진(data: 주소, 큰 파일, 다른 칸)은 거절해야 해요.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const load = () => import(pathToFileURL(path.join(__dirname, '..', '..', 'server', 'story-worker', 'worker.mjs')).href).then(m => m.default);
const WORDS = [['lantern', '등불', 'n'], ['borrow', '빌리다', 'v'], ['brave', '용감한', 'a'], ['whisper', '속삭이다', 'v'], ['harvest', '수확', 'n'], ['encourage', '격려하다', 'v']];
const STORY = '제목: 등불 축제\n줄거리: 한 줄.\n이야기:\n첫 줄이에요.\n가운데 줄이에요.\n끝 줄이에요.\n그림:\nlantern: a lantern';
// JSON 꼴 답 (5번): 서버가 뜻 말 자리에 {영어|뜻 말}을 넣고 그림을 이야기 차례로 놓아요
const JSTORY = {
  title: '등불 축제', plan: '한 줄.',
  lines: [
    { text: '마을에 축제가 열렸어요.', word: '', meaning: '' },
    { text: '소녀는 이웃에게 등불을 빌렸어요.', word: 'borrow', meaning: '빌렸어요.' },
    { text: '바람 속에서도 등불은 꺼지지 않았어요.', word: 'LANTERN', meaning: '등불' },
    { text: '친구가 {brave|용감한} 얼굴로 웃었어요.', word: 'brave', meaning: '용감한' },
    { text: '소녀는 작게 속삭였어요.', word: 'whisper', meaning: '속삭이다' }
  ],
  pictures: [{ word: 'lantern', scene: 'a paper lantern glowing' }, { word: 'borrow', scene: 'a girl borrowing a lantern' }, { word: 'brave', scene: 'a brave friend' }]
};
const JTEXT = ['제목: 등불 축제', '줄거리: 한 줄.', '이야기:', '마을에 축제가 열렸어요.', '소녀는 이웃에게 등불을 {borrow|빌렸어요}.',
  '바람 속에서도 {lantern|등불}은 꺼지지 않았어요.', '친구가 {brave|용감한} 얼굴로 웃었어요.', '소녀는 작게 속삭였어요.',
  '그림:', 'borrow: a girl borrowing a lantern', 'lantern: a paper lantern glowing', 'brave: a brave friend'].join('\n');
const sys = c => c.input.messages ? c.input.messages[0].content : c.input.instructions;
const usr = c => c.input.messages ? c.input.messages[1].content : c.input.input;

function fakeEnv(answer = { response: STORY }, extra = {}) {
  const calls = [];
  return { calls, env: { WG_TOKEN: 'test-token-123', AI: { run: async (model, input) => { calls.push({ model, input }); return typeof answer === 'function' ? answer(model, input) : answer; } }, ...extra } };
}
const req = (body, { token = 'test-token-123', origin, type = 'application/json', method = 'POST', url = 'https://s.example/story' } = {}) => {
  const headers = { 'content-type': type };
  if (token) headers.authorization = 'Bearer ' + token;
  if (origin) headers.origin = origin;
  return new Request(url, { method, headers, body: method === 'POST' ? (typeof body === 'string' ? body : JSON.stringify(body)) : undefined });
};

test('story server: a right request gets the story text, words are sent to the AI with the rules', async () => {
  const w = await load(), { env, calls } = fakeEnv();
  const r = await w.fetch(req({ words: WORDS }), env);
  assert.equal(r.status, 200);
  const j = await r.json();
  assert.equal(j.text, STORY);
  assert.equal(j.model, w._.MODELS[0]);
  assert.equal(calls.length, 1);
  const sent = JSON.stringify(calls[0].input);
  assert.match(sent, /lantern - 등불/);
  assert.match(sent, /이야기 8~10줄/);
});

test('story server: wrong or missing key, other sites, and unset server are refused', async () => {
  const w = await load(), { env, calls } = fakeEnv();
  assert.equal((await w.fetch(req({ words: WORDS }, { token: 'nope' }), env)).status, 401);
  assert.equal((await w.fetch(req({ words: WORDS }, { token: '' }), env)).status, 401);
  assert.equal((await w.fetch(req({ words: WORDS }, { origin: 'https://evil.example' }), env)).status, 403);
  const ok = await w.fetch(req({ words: WORDS }, { origin: 'https://areweloststars.github.io' }), env);
  assert.equal(ok.status, 200);
  assert.equal(ok.headers.get('access-control-allow-origin'), 'https://areweloststars.github.io');
  const pre = await w.fetch(new Request('https://s.example/story', { method: 'OPTIONS', headers: { origin: 'https://areweloststars.github.io' } }), env);
  assert.equal(pre.status, 204);
  assert.equal((await w.fetch(req({ words: WORDS }), { AI: env.AI })).status, 503);
  assert.equal(calls.length, 1);
});

test('story server: photos and anything that is not word text are refused before the AI', async () => {
  const w = await load(), { env, calls } = fakeEnv();
  const png = 'data:image/png;base64,' + 'A'.repeat(3000);
  const bad = [
    req({ words: WORDS, photo: 'x' }),
    req({ words: WORDS, image: png }),
    req({ words: [...WORDS.slice(0, 5), ['img', png]] }),
    req({ words: [...WORDS.slice(0, 5), ['data:image/png;base64,AAAA', '그림']] }),
    req({ words: [...WORDS.slice(0, 5), [{ en: 'cat', ko: '고양이', image: 'x' }]] }),
    req({ words: [...WORDS.slice(0, 5), { en: 'cat', ko: '고양이', image: 'x' }] }),
    req({ words: [...WORDS.slice(0, 5), ['cat', '{고양이|x}']] }),
    req({ words: WORDS.slice(0, 2) }),
    req({ words: [...WORDS, ...WORDS] }),
    req({ words: [...WORDS.slice(0, 5), ['lantern', '랜턴']] }),
    req({ words: WORDS, model: 'gpt-4o' }),
    req({ words: WORDS, model: '@cf/x/y<script>' }),
    req({ words: WORDS, effort: 'xhigh' }),
    req('not json'),
    req([1, 2, 3]),
    req(JSON.stringify({ words: WORDS }), { type: 'image/png' }),
    req(JSON.stringify({ words: WORDS }), { type: 'multipart/form-data; boundary=x' })
  ];
  for (const b of bad) assert.ok([400, 413, 415].includes((await w.fetch(b, env)).status));
  assert.equal(calls.length, 0);
  const big = await w.fetch(req(JSON.stringify({ words: WORDS, pad: ' '.repeat(5000) })), env);
  assert.equal(big.status, 413);
});

test('story server: other paths and methods', async () => {
  const w = await load(), { env } = fakeEnv();
  assert.equal((await w.fetch(new Request('https://s.example/'), env)).status, 200);
  assert.equal((await w.fetch(new Request('https://s.example/nope'), env)).status, 404);
  assert.equal((await w.fetch(new Request('https://s.example/story'), env)).status, 405);
});

test('story server: reads chat, responses and thinking answers; picks a listed model', async () => {
  const w = await load(), t = w._.textOf;
  assert.equal(t({ response: 'a' }), 'a');
  assert.equal(t({ choices: [{ message: { content: 'b' } }] }), 'b');
  assert.equal(t({ output: [{ type: 'reasoning', content: [{ type: 'reasoning_text', text: 'think' }] }, { type: 'message', content: [{ type: 'output_text', text: 'c' }] }] }), 'c');
  assert.equal(w._.clean('<think>hmm</think>\n제목: x'), '제목: x');
  // 굵은 제목을 따로 한 줄에 쓰고 줄마다 번호를 붙인 답도 앱이 읽는 꼴로
  assert.equal(w._.clean('**제목**  \n등불 축제  \n\n**줄거리:** 한 줄.\n\n**이야기**\n1. 첫 줄이에요.\n2. 끝 줄이에요.\n\n### 그림\n- lantern: a lantern'),
    '제목: 등불 축제\n줄거리: 한 줄.\n이야기:\n첫 줄이에요.\n끝 줄이에요.\n그림:\nlantern: a lantern');
  // gpt-oss가 생각 글을 답에 섞으면 마지막 '제목' 줄부터만
  const clean = '제목: 등불 축제\n줄거리: 한 줄.\n이야기:\n첫 줄이에요.';
  assert.equal(w._.clean('analysis: We need 제목: 14자 이하.\n제목 rules...\nassistantfinal**제목:** 등불 축제\n줄거리: 한 줄.\n이야기:\n첫 줄이에요.'), clean);
  assert.equal(w._.clean('analysis: plan the story\n제목: (생각 중)\n...\n제목: 등불 축제\n줄거리: 한 줄.\n이야기:\n첫 줄이에요.'), clean);
  // 망가진 답('!!!!…')이면 한 번 더 물어요
  let n = 0;
  const e0 = fakeEnv(() => (++n === 1 ? { response: '!'.repeat(200) } : { response: STORY }));
  assert.equal((await (await w.fetch(req({ words: WORDS }), e0.env)).json()).text, STORY);
  assert.equal(n, 2);
  assert.equal((await w.fetch(req({ words: WORDS, effort: 'max' }), e0.env)).status, 400);
  // 빈 답이면 답의 꼴만 돌려줘요 (단어·답 글은 넣지 않아요), 답이 있으면 쓴 토큰 수도
  const e4 = fakeEnv({ choices: [{ finish_reason: 'length', message: { content: null, reasoning_content: 'x'.repeat(50) } }], usage: { prompt_tokens: 2100, completion_tokens: 4000 } });
  const r4 = await w.fetch(req({ words: WORDS, model: '@cf/qwen/qwen3.8-27b' }), e4.env);
  assert.equal(r4.status, 502);
  const j4 = await r4.json();
  assert.deepEqual(j4.shape, { keys: ['choices', 'usage'], finish: 'length', content: 'object', reasoning: 50, usage: { in: 2100, out: 4000 } });
  assert.doesNotMatch(JSON.stringify(j4), /lantern|등불/);
  assert.equal(e4.calls[0].input.reasoning_effort, 'low'); // 38판: Qwen 기본 생각은 low (23판은 보통)
  const e5 = fakeEnv({ response: STORY, usage: { prompt_tokens: 2000, completion_tokens: 900 } });
  const j5 = await (await w.fetch(req({ words: WORDS, model: '@cf/openai/gpt-oss-120b' }), e5.env)).json();
  assert.deepEqual([j5.tries, j5.usage], [1, { in: 2000, out: 900 }]);
  assert.equal(e5.calls[0].input.reasoning.effort, 'low');
  // gpt-oss는 Responses 꼴로 묻고, 안 되면 채팅 꼴로 다시
  const { env, calls } = fakeEnv((model, input) => { if (input.input) throw new Error('bad input'); return { response: STORY }; });
  const r = await w.fetch(req({ words: WORDS, model: '@cf/openai/gpt-oss-20b' }), env);
  assert.equal(r.status, 200);
  assert.deepEqual(calls.map(c => Object.keys(c.input)[0]), ['instructions', 'messages']);
  // WG_MODELS로 목록을 바꾸면 그 목록만
  const e2 = fakeEnv(undefined, { WG_MODELS: '@cf/a/one, @cf/b/two', WG_MODEL: '@cf/b/two' });
  const r2 = await w.fetch(req({ words: WORDS }), e2.env);
  assert.equal((await r2.json()).model, '@cf/b/two');
  assert.equal((await w.fetch(req({ words: WORDS, model: '@cf/openai/gpt-oss-120b' }), e2.env)).status, 400);
  // 하루 한도를 넘으면 429
  const e3 = fakeEnv(() => { throw new Error('4006: you have used up your daily free allocation of 10,000 neurons'); });
  assert.equal((await w.fetch(req({ words: WORDS }), e3.env)).status, 429);
});

test('story server: the example story in the rules passes the app checker', async () => {
  const w = await load();
  const { parse, check, bootPage } = require('../../tools/finetune/v3/check.cjs');
  const ex = w._.EXAMPLE_TEXT;
  assert.ok(w._.RULES.endsWith('답:\n' + ex));
  const words = [['shepherd', '양치기', 'n'], ['bored', '심심한', 'a'], ['shout', '외치다', 'v'], ['villager', '마을 사람', 'n'], ['believe', '믿다', 'v'], ['regret', '후회하다', 'v']];
  const p = bootPage();
  try {
    const r = check(p, words, parse(ex), true);
    assert.deepEqual(r.why, []);
  } finally { p.close(); }
});

test('story server: thinking is set per model as the Cloudflare docs say, and other @cf models can be tried', async () => {
  const w = await load(), t = w._.thinking;
  assert.deepEqual(t('@cf/google/gemma-4-26b-a4b-it', 'none'), { chat_template_kwargs: { enable_thinking: false } });
  assert.deepEqual(t('@cf/zai-org/glm-4.7-flash', 'none'), { chat_template_kwargs: { enable_thinking: false } });
  assert.deepEqual(t('@cf/nvidia/nemotron-3-120b-a12b', 'none'), { chat_template_kwargs: { enable_thinking: false, force_nonempty_content: true } });
  assert.deepEqual(t('@cf/nvidia/nemotron-3-120b-a12b', 'low'), { chat_template_kwargs: { enable_thinking: true, low_effort: true } });
  assert.deepEqual(t('@cf/qwen/qwen3.8-27b', 'none'), { reasoning_effort: 'low' });
  assert.deepEqual(t('@cf/meta/llama-3.3-70b-instruct-fp8-fast', 'none'), {});
  const { env, calls } = fakeEnv();
  const j = await (await w.fetch(req({ words: WORDS, model: '@cf/google/gemma-4-26b-a4b-it' }), env)).json();
  assert.equal(j.effort, 'none');
  assert.deepEqual(calls[0].input.chat_template_kwargs, { enable_thinking: false });
  assert.equal(calls[0].input.messages[0].role, 'system');
  // 목록 밖 '@cf/회사/이름' 모델도 시험할 수 있어요 (WG_MODELS로 잠그면 못 써요)
  assert.equal((await w.fetch(req({ words: WORDS, model: '@cf/new-co/new-model-1' }), env)).status, 200);
  // 채팅 꼴만 묻는 모델은 오류가 나면 다른 꼴로 다시 묻지 않고 오류를 돌려줘요
  const e2 = fakeEnv(() => { throw new Error('5006: bad input'); });
  const r2 = await w.fetch(req({ words: WORDS, model: '@cf/zai-org/glm-4.7-flash' }), e2.env);
  assert.equal(r2.status, 502);
  assert.equal(e2.calls.length, 1);
});

test('story server: JSON answers (5) become app text, with the response_format each model family wants', async () => {
  const w = await load();
  assert.equal(w._.storyText(JSTORY, WORDS), JTEXT);
  assert.deepEqual(w._.parseJSON('<think>x</think>```json\n{"a": [1, 2,], }\n```'), { a: [1, 2] });
  assert.equal(w._.parseJSON('no json here'), null);
  // 새 모델(gemma): OpenAI 꼴 {name, schema, strict}, 답은 글(JSON)로
  const g = fakeEnv({ choices: [{ message: { content: '```json\n' + JSON.stringify(JSTORY) + '\n```' } }] });
  const jg = await (await w.fetch(req({ words: WORDS, model: '@cf/google/gemma-4-26b-a4b-it', format: 'json' }), g.env)).json();
  assert.equal(jg.text, JTEXT);
  assert.equal(jg.format, 'json');
  assert.deepEqual(g.calls[0].input.response_format, { type: 'json_schema', json_schema: { name: 'answer', schema: w._.STORY_SCHEMA, strict: true } });
  assert.match(sys(g.calls[0]), /"lines"/);
  // 예전 모델(llama): json_schema에 바로 schema, 답은 이미 객체로 와요
  const l = fakeEnv({ response: JSTORY });
  const jl = await (await w.fetch(req({ words: WORDS, model: '@cf/meta/llama-3.3-70b-instruct-fp8-fast', format: 'json' }), l.env)).json();
  assert.equal(jl.text, JTEXT);
  assert.deepEqual(l.calls[0].input.response_format, { type: 'json_schema', json_schema: w._.STORY_SCHEMA });
  // JSON 칸을 정한 요청이 오류면 칸 없이 다시 물어요
  const f = fakeEnv((m, input) => { if (input.response_format) throw new Error('5006: response_format not supported'); return { choices: [{ message: { content: JSON.stringify(JSTORY) } }] }; });
  const jf = await (await w.fetch(req({ words: WORDS, model: '@cf/zai-org/glm-4.7-flash', format: 'json' }), f.env)).json();
  assert.equal(jf.text, JTEXT);
  assert.deepEqual(f.calls.map(c => !!c.input.response_format), [true, false]);
  // gpt-oss는 Responses 꼴로 묻고 (JSON 칸 없이, 규칙 글에 JSON 꼴), 글에서 JSON을 꺼내요
  const o = fakeEnv({ output: [{ type: 'message', content: [{ type: 'output_text', text: 'analysis… assistantfinal' + JSON.stringify(JSTORY) }] }] });
  const jo = await (await w.fetch(req({ words: WORDS, format: 'json', model: '@cf/openai/gpt-oss-120b' }), o.env)).json();
  assert.equal(jo.text, JTEXT);
  assert.equal(o.calls[0].input.response_format, undefined);
  assert.match(o.calls[0].input.instructions, /"lines"/);
  // 꼴 칸 확인
  for (const bad of [{ format: 'xml' }, { plan: 'yes' }, { drafts: 5 }, { drafts: 0 }, { editor: 'gpt-4o' }, { editorEffort: 'max' }, { story: 'x'.repeat(30) }]) {
    assert.equal((await w.fetch(req({ words: WORDS, ...bad }), g.env)).status, 400);
  }
});

test('story server: plan first (8) — the writer gets the skeleton', async () => {
  const w = await load();
  const PLAN = { source: '토끼와 거북이', hero: '느림보 거북 토토', place: '숲속 운동장', problem: '등불이 꺼짐', solution: '친구들과 함께', beats: [{ word: 'borrow', event: '토토가 등불을 빌려요' }] };
  const { env, calls } = fakeEnv((m, input) => (/이야기 설계자/.test(sys({ input })) ? { response: PLAN } : { choices: [{ message: { content: JSON.stringify(JSTORY) } }] }));
  const j = await (await w.fetch(req({ words: WORDS, model: '@cf/google/gemma-4-26b-a4b-it', format: 'json', plan: true }), env)).json();
  assert.equal(calls.length, 2);
  assert.deepEqual(calls[0].input.response_format.json_schema.schema, w._.PLAN_SCHEMA);
  assert.match(usr(calls[1]), /이야기 뼈대/);
  assert.match(usr(calls[1]), /느림보 거북 토토/);
  assert.equal(j.plan.hero, '느림보 거북 토토');
  assert.equal(j.text, JTEXT);
  assert.deepEqual(j.steps.map(s => s.step), ['plan', 'write']);
});

test('story server: writer + editor (7) — drafts from one model, the editor model picks and polishes', async () => {
  const w = await load();
  const E = '@cf/nvidia/nemotron-3-120b-a12b', G = '@cf/google/gemma-4-26b-a4b-it';
  const edited = { ...JSTORY, title: '다듬은 등불 축제' };
  const { env, calls } = fakeEnv((m, input) => ({ choices: [{ message: { content: JSON.stringify(m === E ? edited : JSTORY) } }], usage: { prompt_tokens: 100, completion_tokens: 50 } }));
  const j = await (await w.fetch(req({ words: WORDS, model: G, format: 'json', drafts: 3, editor: E }), env)).json();
  assert.deepEqual(calls.map(c => c.model), [G, G, G, E]);
  const ed = calls[3];
  assert.match(sys(ed), /편집자/);
  assert.match(usr(ed), /초안 3:/);
  assert.deepEqual(ed.input.chat_template_kwargs, { enable_thinking: true, low_effort: true });
  assert.equal(j.drafts.length, 3);
  assert.equal(j.editor, E);
  assert.equal(j.edited, true);
  assert.match(j.text, /^제목: 다듬은 등불 축제/);
  assert.deepEqual(j.usage, { in: 400, out: 200 });
  // 편집자 답이 망가지면 첫 초안을 돌려줘요
  const b = fakeEnv((m) => ({ choices: [{ message: { content: m === E ? '!'.repeat(100) : JSON.stringify(JSTORY) } }] }));
  const jb = await (await w.fetch(req({ words: WORDS, model: G, format: 'json', drafts: 2, editor: E }), b.env)).json();
  assert.equal(jb.edited, false);
  assert.equal(jb.text, JTEXT);
});

test('story server: /fix (6) gets only text — the story and the checker problems — and returns the fixed story', async () => {
  const w = await load();
  const url = 'https://s.example/fix', problems = ["6줄: '허락'은(는) 허락하다의 뜻이 아니에요", 'solve: 이야기에 0번 (한 번이어야 해요)'];
  const { env, calls } = fakeEnv({ choices: [{ message: { content: JSON.stringify(JSTORY) } }] });
  const r = await w.fetch(req({ words: WORDS, story: JTEXT, problems, model: '@cf/google/gemma-4-26b-a4b-it', format: 'json' }, { url }), env);
  assert.equal(r.status, 200);
  const j = await r.json();
  assert.equal(j.text, JTEXT);
  assert.match(sys(calls[0]), /점검기가 찾은 문제 목록/);
  assert.match(usr(calls[0]), /허락하다의 뜻이 아니에요/);
  assert.match(usr(calls[0]), /고칠 이야기:\n제목: 등불 축제/);
  assert.deepEqual(j.steps.map(s => s.step), ['fix']);
  const bad = [
    { words: WORDS, story: JTEXT + '\ndata:image/png;base64,AAAA', problems },
    { words: WORDS, story: JTEXT, problems: 'x' },
    { words: WORDS, story: JTEXT, problems: [] },
    { words: WORDS, story: JTEXT, problems, photo: 'x' },
    { words: WORDS, story: 'short', problems },
    { words: WORDS, story: JTEXT, problems: ['<img src=x>'] }
  ];
  for (const b of bad) assert.equal((await w.fetch(req(b, { url }), env)).status, 400);
  assert.equal((await w.fetch(req(JSON.stringify({ words: WORDS, story: JTEXT, problems, pad: 'x'.repeat(17000) }), { url }), env)).status, 413);
  assert.equal(calls.length, 1);
});

test('story server: PLAYGROUND.md (1) has the same rules as the server', async () => {
  const fs = require('node:fs');
  const { playground } = await import(pathToFileURL(path.join(__dirname, '..', '..', 'server', 'story-worker', 'playground.mjs')).href);
  const file = path.join(__dirname, '..', '..', 'server', 'story-worker', 'PLAYGROUND.md');
  assert.equal(fs.readFileSync(file, 'utf8'), playground(), 'PLAYGROUND.md가 규칙 글과 달라요. node server/story-worker/playground.mjs 로 다시 만들어요');
});

test('story server: Qwen 3.8 27B is the default (2026-11-25, Nemotron retired), thinking low since 38판, always room to think', async () => {
  const w = await load();
  assert.deepEqual(await (await w.fetch(new Request('https://s.example/'), fakeEnv().env)).json(), { ok: true, v: 46 });
  const { env, calls } = fakeEnv();
  const j = await (await w.fetch(req({ words: WORDS }), env)).json();
  assert.equal(j.model, '@cf/qwen/qwen3.8-27b');
  assert.equal(j.effort, 'low'); // 38판: 사용자가 생각 low로 정했어요 (2026-12-22)
  assert.equal(calls[0].input.reasoning_effort, 'low');
  assert.equal(calls[0].input.max_tokens, 12000);
  // Qwen은 생각 low여도 글자 한도를 넉넉히 (4천이면 생각에 다 써서 빈 답)
  await w.fetch(req({ words: WORDS, effort: 'medium' }), env);
  assert.equal(calls[1].input.reasoning_effort, 'medium');
  assert.equal(calls[1].input.max_tokens, 12000);
  // 다른 모델은 그대로: Nemotron 기본 low면 4천, medium이면 1만 2천
  await w.fetch(req({ words: WORDS, model: '@cf/nvidia/nemotron-3-120b-a12b' }), env);
  assert.deepEqual(calls[2].input.chat_template_kwargs, { enable_thinking: true, low_effort: true });
  assert.equal(calls[2].input.max_tokens, 4000);
  await w.fetch(req({ words: WORDS, model: '@cf/nvidia/nemotron-3-120b-a12b', effort: 'medium' }), env);
  assert.equal(calls[3].input.max_tokens, 12000);
});

// 7판 (2026-11-04): 표시 없이 쓰기(plain)와 흘려 받기(stream). Nemotron이 {영어|뜻} 표시 때문에 문장을 깨뜨리고,
// 생각 보통(medium)은 한 번에 받으면 2분쯤에 끊겨서(3046) 더했어요
const SHEPHERD = [['shepherd', '양치기', 'n'], ['bored', '심심한', 'a'], ['shout', '외치다', 'v'], ['villager', '마을 사람', 'n'], ['believe', '믿다', 'v'], ['regret', '후회하다', 'v']];

test('story server v7: plain — the writer writes no {} marks, and the app can put the marks back (retag)', async () => {
  const w = await load();
  const s = w._.writerSystem('plain');
  assert.match(s, /\{ \} \| 같은 표시는 쓰지 않아요/);
  const ex = s.slice(s.lastIndexOf('답:\n') + 3);
  assert.equal(ex, w._.untag(w._.EXAMPLE_TEXT));
  assert.doesNotMatch(ex.split('그림:')[0], /[{}|]/);
  const { parse, check, retag, bootPage } = require('../../tools/finetune/v3/check.cjs');
  const p = bootPage();
  try {
    const o = retag(p, SHEPHERD, parse(ex));
    assert.equal(o.retagged.length, 6);
    assert.deepEqual(check(p, SHEPHERD, o, true).why, []);
  } finally { p.close(); }
  // 답은 text처럼 다듬어요 (굵은 글씨 떼기)
  const { env, calls } = fakeEnv({ response: STORY.replace('제목: 등불 축제', '**제목:** 등불 축제') });
  const j = await (await w.fetch(req({ words: WORDS, format: 'plain' }), env)).json();
  assert.equal(j.format, 'plain');
  assert.equal(j.text, STORY);
  assert.equal(sys(calls[0]), s);
  // plain으로 고쳐 쓸 때는 앱이 붙인 표시를 떼고 넘겨요
  await w.fetch(req({ words: WORDS, story: JTEXT, problems: ['whisper: 이야기에 0번'], format: 'plain' }, { url: 'https://s.example/fix' }), env);
  assert.equal(sys(calls[1]), w._.roleSystem(w._.FIXER, 'plain'));
  assert.match(usr(calls[1]), /소녀는 이웃에게 등불을 빌렸어요\./);
  assert.doesNotMatch(usr(calls[1]).split('점검기가 찾은 문제')[0], /\{borrow\|/);
});

test('story server v7: stream passes the AI stream through as it comes, only for one-call text/plain', async () => {
  const w = await load();
  const chunks = ['data: {"choices":[{"delta":{"reasoning_content":"생각"}}]}\n\n', 'data: {"choices":[{"delta":{"content":"제목: 등불"}}]}\n\n',
    'data: {"choices":[],"usage":{"prompt_tokens":2000,"completion_tokens":3000}}\n\n', 'data: [DONE]\n\n'];
  const sse = () => new ReadableStream({ start(c) { for (const x of chunks) c.enqueue(new TextEncoder().encode(x)); c.close(); } });
  const { env, calls } = fakeEnv((m, input) => (input.stream ? sse() : { response: STORY }));
  const r = await w.fetch(req({ words: WORDS, effort: 'medium', format: 'plain', stream: true }, { origin: 'https://areweloststars.github.io' }), env);
  assert.equal(r.status, 200);
  assert.match(r.headers.get('content-type'), /^text\/event-stream/);
  assert.equal(r.headers.get('access-control-allow-origin'), 'https://areweloststars.github.io');
  assert.equal(await r.text(), chunks.join(''));
  const input = calls[0].input;
  assert.equal(input.stream, true);
  assert.deepEqual(input.stream_options, { include_usage: true });
  assert.equal(input.reasoning_effort, 'medium'); // 23판: 기본 모델 Qwen 3.8
  assert.equal(input.max_tokens, 12000);
  assert.equal(input.messages[0].content, w._.writerSystem('plain'));
  assert.match(input.messages[1].content, /lantern - 등불/);
  // /fix도 흘려 받아요 (text 꼴이면 표시를 그대로 넘겨요)
  const f = await w.fetch(req({ words: WORDS, story: JTEXT, problems: ['whisper: 이야기에 0번'], stream: true }, { url: 'https://s.example/fix' }), env);
  assert.equal(f.status, 200);
  await f.text();
  assert.equal(calls[1].input.messages[0].content, w._.roleSystem(w._.FIXER, 'text'));
  assert.match(calls[1].input.messages[1].content, /\{borrow\|빌렸어요\}/);
  // 안 되는 것: 참·거짓이 아님, JSON 꼴, 뼈대, 초안, 편집자 → AI를 부르지 않고 거절 (gpt-oss는 22판부터 한 번에 받아 답해요)
  for (const bad of [{ stream: 'yes' }, { stream: true, format: 'json' }, { stream: true, plan: true }, { stream: true, drafts: 2 }, { stream: true, editor: '@cf/google/gemma-4-26b-a4b-it' }]) {
    assert.equal((await w.fetch(req({ words: WORDS, ...bad }), env)).status, 400, JSON.stringify(bad));
  }
  assert.equal(calls.length, 2);
  // 흘려 받기 전에 하루 무료 한도 오류 → 429 (다른 길과 같게), 흘려 받기 답이 아니면 502
  const lim = fakeEnv(() => { throw new Error('4006: you have used up your daily free allocation of 10,000 neurons'); });
  assert.equal((await w.fetch(req({ words: WORDS, stream: true }), lim.env)).status, 429);
  assert.equal((await w.fetch(req({ words: WORDS, stream: true }), fakeEnv({ response: STORY }).env)).status, 502);
});

// 8판 (2026-11-05): 흘려 받아도 Workers AI는 120초에서 끊어요. 붐비는 때는 생각 보통이 끝나기 전에 끊겨서(9편 가운데 8편)
// 앱이 끊긴 흘려 받기에서 모은 생각 글(notes)을 보내고 생각 끔으로 다시 물으면, 그 생각대로 빨리 써요
test('story server v8: notes — the thinking from a cut stream comes back as notes, only as text, only for one-call text/plain', async () => {
  const w = await load();
  const notes = 'Pick a twist on the ant and the grasshopper. Hero: a sleepy grasshopper. Order: lantern, borrow, brave.\n'.repeat(60);
  const { env, calls } = fakeEnv((m, input) => (input.stream ? new ReadableStream({ start(c) { c.enqueue(new TextEncoder().encode('data: [DONE]\n\n')); c.close(); } }) : { response: STORY }));
  const r = await w.fetch(req({ words: WORDS, format: 'plain', effort: 'none', stream: true, notes }), env);
  assert.equal(r.status, 200);
  await r.text();
  const u = calls[0].input.messages[1].content;
  assert.match(u, /lantern - 등불/);
  assert.ok(u.includes('<메모>\n' + notes.trim() + '\n</메모>'));
  assert.ok(u.endsWith('</메모>\n답:'));
  assert.match(u, /문장에는 영어 단어를 쓰지 않고 받은 뜻\(한국어 뜻 말\)으로 써요/); // 15판: 메모로 다시 쓴 박물관 이야기가 영어를 섞었어요
  assert.equal(calls[0].input.reasoning_effort, 'low'); // 23판: Qwen은 생각을 끌 수 없어 가장 짧게(low)
  // 한 번에 받는 길도 메모를 넘겨요
  const j = await (await w.fetch(req({ words: WORDS, format: 'plain', effort: 'none', notes: 'Hero: a fox.' }), env)).json();
  assert.equal(j.text, STORY);
  assert.match(usr(calls[1]), /<메모>\nHero: a fox\.\n<\/메모>/);
  // 메모가 없는 요청은 지금처럼 단어만이라 2KB까지 (메모 없는 큰 요청은 거절)
  assert.equal((await w.fetch(req(JSON.stringify({ words: WORDS, effort: 'none', pad: 'x'.repeat(3000) })), env)).status, 413);
  // 안 되는 것: 글이 아님, 빈 글, 2만 자 넘음, 사진(data:·base64·띄어쓰기 없는 긴 덩어리), JSON 꼴·뼈대·초안·편집자, /fix
  const blob = 'iVBORw0KGgoAAAANSUhEUgAA'.repeat(10);
  for (const bad of [{ notes: 5 }, { notes: '  ' }, { notes: 'a '.repeat(10001) }, { notes: 'see data:image/png;base64,AAAA' }, { notes: 'plan ' + blob },
    { notes: 'x', format: 'json' }, { notes: 'x', plan: true }, { notes: 'x', drafts: 2 }, { notes: 'x', editor: '@cf/google/gemma-4-26b-a4b-it' }]) {
    assert.equal((await w.fetch(req({ words: WORDS, ...bad }), env)).status, 400, JSON.stringify(bad).slice(0, 80));
  }
  assert.equal((await w.fetch(req({ words: WORDS, story: JTEXT, problems: ['x'], notes: 'x' }, { url: 'https://s.example/fix' }), env)).status, 400);
  assert.equal(calls.length, 2);
  // 메모가 2만 자 가까이 되어도 받아요 (요청이 2KB를 넘어도)
  const long = 'The grasshopper plays music while ants work. '.repeat(440).slice(0, w._.MAX_NOTES);
  assert.equal((await w.fetch(req({ words: WORDS, effort: 'none', notes: long }), env)).status, 200);
});

// 10판 (2026-11-06): 이야기 꼴 style — 사용자가 'simple'(한 인물이 한 가지 일을 차례로 겪는 쉬운 이야기)을 골랐어요.
// 지금까지의 꼴(twist, 명작 비틀기)이 기본이고 규칙 글·PLAYGROUND.md는 그대로예요
test('story server v10: style simple — easy step-by-step stories with their own example; twist stays the default', async () => {
  const w = await load();
  const s = w._.writerSystem('plain', 'simple');
  assert.match(s, /가장 중요한 것: 앞뒤가 이어지는 쉬운 이야기/);
  assert.match(s, /동화를 비틀거나 반전을 넣지 않아요/);
  assert.doesNotMatch(s, /명작 동화·전래 동화·신화 가운데 하나를 골라 비틀거나/);
  assert.ok(s.endsWith('답:\n' + w._.untag(w._.EXAMPLE_SIMPLE_TEXT)));
  assert.equal(w._.writerSystem('text'), w._.RULES);
  assert.equal(w._.storyRules(), w._.storyRules('twist'));
  // 쉬운 보기 이야기도 앱 점검기를 통과하고, 표시를 떼도 앱이 다시 붙여요
  const { parse, check, retag, bootPage } = require('../../tools/finetune/v3/check.cjs');
  const words = [['apron', '앞치마', 'n'], ['flour', '밀가루', 'n'], ['oven', '오븐', 'n'], ['careful', '조심스러운', 'a'], ['decorate', '장식하다', 'v'], ['surprise', '깜짝 놀라게 하다', 'v']];
  const p = bootPage();
  try {
    assert.deepEqual(check(p, words, parse(w._.EXAMPLE_SIMPLE_TEXT), true).why, []);
    const o = retag(p, words, parse(w._.untag(w._.EXAMPLE_SIMPLE_TEXT)));
    assert.equal(o.retagged.length, 6);
    assert.deepEqual(check(p, words, o, true).why, []);
  } finally { p.close(); }
  // 요청: /story·/fix·흘려 받기 모두 이야기 꼴을 따라요, 모르는 꼴은 거절
  const sse = () => new ReadableStream({ start(c) { c.enqueue(new TextEncoder().encode('data: [DONE]\n\n')); c.close(); } });
  const { env, calls } = fakeEnv((m, input) => (input.stream ? sse() : { response: STORY }));
  const j = await (await w.fetch(req({ words: WORDS, style: 'simple' }), env)).json();
  assert.equal(j.style, 'simple');
  assert.equal(sys(calls[0]), w._.writerSystem('text', 'simple'));
  await (await w.fetch(req({ words: WORDS, style: 'simple', format: 'plain', effort: 'medium', stream: true }), env)).text();
  assert.equal(calls[1].input.messages[0].content, s);
  await w.fetch(req({ words: WORDS, story: JTEXT, problems: ['whisper: 이야기에 0번'], format: 'plain', style: 'simple' }, { url: 'https://s.example/fix' }), env);
  assert.equal(sys(calls[2]), w._.roleSystem(w._.FIXER, 'plain', 'simple'));
  await w.fetch(req({ words: WORDS }), env);
  assert.equal(sys(calls[3]), w._.RULES);
  assert.equal((await w.fetch(req({ words: WORDS, style: 'fancy' }), env)).status, 400);
  assert.equal(calls.length, 4);
});

// 11판 (2026-11-06): /group — 단어장 전체를 6개씩, 한 장면에 어울리는 묶음으로 (사용자: 뉴런을 묶는 데 집중).
// /story의 scene — 그 묶음의 장면과 단어마다 일어나는 일대로 써요
const DECK = ['alpha', 'bravo', 'charlie', 'delta', 'echo', 'foxtrot', 'golf', 'hotel', 'india', 'juliet', 'kilo', 'lima', 'mike', 'november', 'oscar',
  'papa', 'quebec', 'romeo', 'sierra', 'tango', 'uniform', 'victor', 'whiskey', 'xray', 'yankee', 'zulu', 'apple', 'banana', 'cherry', 'grape'].map((en, i) => [en, '뜻' + (i + 1), 'n']);
test('story server v11: /group splits a whole word list into one-scene groups of six; /story follows a group scene', async () => {
  const w = await load();
  const GROUPS = JSON.stringify({ groups: [{ scene: '소녀가 부엌에서 케이크를 만들어요.', words: DECK.slice(0, 6).map(([word]) => ({ word, event: word + ' 일이 일어나요.' })) }] });
  const sse = () => new ReadableStream({ start(c) { c.enqueue(new TextEncoder().encode('data: [DONE]\n\n')); c.close(); } });
  const answer = input => (input.messages[0].content === w._.GROUPER ? GROUPS : STORY);
  const { env, calls } = fakeEnv((m, input) => (input.stream ? sse() : { choices: [{ message: { content: answer(input) } }], usage: { prompt_tokens: 900, completion_tokens: 2000 } }));
  const url = 'https://s.example/group';
  const j = await (await w.fetch(req({ words: DECK, effort: 'medium' }, { url }), env)).json();
  assert.equal(j.text, GROUPS);
  assert.equal(j.steps[0].step, 'group');
  assert.equal(sys(calls[0]), w._.GROUPER);
  assert.match(usr(calls[0]), /단어 30개 → 6개씩 묶음 5개/);
  assert.match(usr(calls[0]), /grape - 뜻30/);
  assert.equal(calls[0].input.reasoning_effort, 'medium'); // 23판: 기본 모델 Qwen 3.8
  // 두 번째 생각: 앞서 받은 묶음을 따져 보고 바꿔요
  const r2 = await (await w.fetch(req({ words: DECK, effort: 'medium', draft: GROUPS }, { url }), env)).json();
  assert.equal(r2.steps[0].step, 'review');
  assert.ok(usr(calls[1]).includes('<초안>\n' + GROUPS + '\n</초안>'));
  // 흘려 받기도 돼요 (생각 보통이 120초 안에 끝나게)
  const s = await w.fetch(req({ words: DECK, effort: 'medium', stream: true }, { url }), env);
  assert.match(s.headers.get('content-type'), /^text\/event-stream/);
  await s.text();
  assert.equal(calls[2].input.messages[0].content, w._.GROUPER);
  // 안 되는 것: 단어 6개 미만·40개 넘음, 이야기 칸(format), 사진 같은 초안, 초안 없이 큰 요청
  const many = Array.from({ length: 41 }, (_, i) => ['w' + String.fromCharCode(97 + (i % 26)) + String.fromCharCode(97 + Math.floor(i / 26)), '뜻', 'n']);
  for (const bad of [{ words: DECK.slice(0, 5) }, { words: many }, { words: DECK, format: 'plain' }, { words: DECK, draft: 'x ' + 'QUJD'.repeat(50) }, { words: DECK, draft: 7 }]) {
    assert.equal((await w.fetch(req(bad, { url }), env)).status, 400, JSON.stringify(bad).slice(0, 60));
  }
  assert.equal((await w.fetch(req(JSON.stringify({ words: DECK, pad: 'x'.repeat(7000) }), { url }), env)).status, 413);
  assert.equal(calls.length, 3);
  // /story의 장면: 묶음의 장면·일대로 써요 (메모 없이도 2KB를 넘을 수 있어요)
  const scene = '장면: 소녀가 부엌에서 케이크를 만들어요.\n' + WORDS.map(([en]) => `- ${en}: ${en}을 써요.`).join('\n') + '\n' + '덧붙임 '.repeat(200);
  const st = await (await w.fetch(req({ words: WORDS, format: 'plain', effort: 'medium', scene }), env)).json();
  assert.equal(st.text, STORY);
  assert.ok(usr(calls[3]).includes('<장면>\n' + scene.trim() + '\n</장면>'));
  for (const bad of [{ scene: 'x', format: 'json' }, { scene: 'x', plan: true }, { scene: 'ㄱ'.repeat(3001) }, { scene: '' }]) {
    assert.equal((await w.fetch(req({ words: WORDS, ...bad }), env)).status, 400, JSON.stringify(bad).slice(0, 60));
  }
  assert.equal(calls.length, 4);
});

// 14판 (2026-11-09): AI가 단어를 더하는 free(12·13판)는 사용자 판정으로 없앴어요 ("더한 단어는 모두 부자연스러워").
// 단어장 단어 4개 묶음은 자연스러웠어요 → size 4 (남으면 5개까지), 단어장에 없는 단어는 더하지 않아요
test('story server v14: /group size 4 — groups of four list words, no added words; free is gone', async () => {
  const w = await load();
  const { env, calls } = fakeEnv({ choices: [{ message: { content: '{"groups":[]}' } }] });
  const url = 'https://s.example/group';
  await w.fetch(req({ words: DECK, effort: 'medium', size: 4 }, { url }), env);
  assert.equal(sys(calls[0]), w._.grouper(4));
  assert.match(sys(calls[0]), /단어를 4개씩 묶어요/);
  assert.match(sys(calls[0]), /단어장에 없는 단어를 더하지 않아요/);
  // 15판: 안 맞는 단어는 억지로 넣지 않고 남은 단어로, 주인공은 어린이
  assert.match(sys(calls[0]), /억지로 넣지 말고 남은 단어\(leftover\)로/);
  assert.match(sys(calls[0]), /"leftover":/);
  assert.match(sys(calls[0]), /주인공은 어린이예요/);
  assert.doesNotMatch(sys(calls[0]), /하나씩 더해요/);
  assert.doesNotMatch(sys(calls[0]), /added/);
  assert.match(usr(calls[0]), /단어 30개 → 정말 잘 어울리는 4개씩만 묶어요. 안 맞는 단어는 남은 단어로\):/);
  // 기본(6)은 11판 글 그대로
  await w.fetch(req({ words: DECK, effort: 'medium' }, { url }), env);
  assert.equal(sys(calls[1]), w._.GROUPER);
  assert.match(usr(calls[1]), /단어 30개 → 6개씩 묶음 5개\):/);
  for (const bad of [{ size: 5 }, { size: '4' }, { free: true }]) assert.equal((await w.fetch(req({ words: DECK, ...bad }, { url }), env)).status, 400, JSON.stringify(bad));
  assert.equal((await w.fetch(req({ words: WORDS, size: 4 }), env)).status, 400);
  assert.equal(calls.length, 2);
});

// 19판 (2026-11-14): /group pick — 여러 번 묶어 모은 후보 가운데 가장 나은 것만 고르기
test('story server v19: /group pick chooses the best of pooled candidate groups', async () => {
  const w = await load();
  const { env, calls } = fakeEnv({ choices: [{ message: { content: '{"groups":[],"leftover":[]}' } }] });
  const url = 'https://s.example/group', draft = JSON.stringify({ candidates: [{ scene: '장면', words: [{ word: 'alpha', event: '일' }] }] });
  await w.fetch(req({ words: DECK, effort: 'medium', size: 4, pick: true, draft }, { url }), env);
  assert.equal(sys(calls[0]), w._.grouper(4));
  assert.match(usr(calls[0]), /후보 묶음이에요\. 묶기를 여러 번 해서 모은 것이라/);
  assert.match(usr(calls[0]), /후보를 고치거나 새로 만들지 않아요/);
  assert.ok(usr(calls[0]).includes('<초안>\n' + draft + '\n</초안>'));
  assert.equal((await w.fetch(req({ words: DECK, size: 4, pick: 'yes', draft }, { url }), env)).status, 400);
});

// 20판 (2026-11-17): /group story — 묶음마다 이야기 한 편을 함께 써요 (사용자가 이야기 전체를 읽고 고르게)
test('story server v20: /group story writes a whole story for each group', async () => {
  const w = await load();
  const { env, calls } = fakeEnv({ choices: [{ message: { content: '{"groups":[],"leftover":[]}' } }] });
  const url = 'https://s.example/group';
  assert.equal((await w.fetch(req({ words: DECK, effort: 'medium', size: 4, story: true }, { url }), env)).status, 200);
  assert.equal(sys(calls[0]), w._.grouper(4, true));
  assert.match(sys(calls[0]), /"title": "이야기 제목/);
  assert.match(sys(calls[0]), /다음 일은 앞 일 때문에 일어나요/);
  assert.ok(!w._.grouper(4).includes('"story"'));
  // size 4의 처음 묶기에만
  assert.equal((await w.fetch(req({ words: DECK, size: 6, story: true }, { url }), env)).status, 400);
  assert.equal((await w.fetch(req({ words: DECK, size: 4, story: 'yes' }, { url }), env)).status, 400);
  assert.equal((await w.fetch(req({ words: DECK, size: 4, story: true, draft: '{"groups":[]}' }, { url }), env)).status, 400);
});

// 22판 (2026-11-23): Nemotron이 내려가 gpt-oss로 재 보니 꼴을 덜 지켜서 — story일 때만 요청 끝(답: 앞)에 점검표, 예에 시험 단어 없이
test('story server v22: /group story adds a checklist before the answer (only with story)', async () => {
  const w = await load();
  const { env, calls } = fakeEnv({ choices: [{ message: { content: '{"groups":[],"leftover":[]}' } }] });
  const url = 'https://s.example/group';
  await w.fetch(req({ words: DECK, effort: 'medium', size: 4, story: true }, { url }), env);
  // 41판: 문장 수 점검은 지웠어요 (사용자 지시). 첫·끝 문장 점검은 그대로예요
  assert.match(usr(calls[0]), /답하기 전에 묶음마다 점검해요[\s\S]*첫 문장과 끝 문장에는 묶음의 단어가 없어요[\s\S]*"~어요"로 끝나요[\s\S]*\n답:$/);
  await w.fetch(req({ words: DECK, effort: 'medium', size: 4 }, { url }), env);
  assert.ok(!usr(calls[1]).includes('답하기 전에 묶음마다 점검해요'));
  const { TEST_SETS } = require('../../tools/finetune/v3/check.cjs');
  const check = w._.groupAsk(DECK, null, null, 4, false, true).split('답하기 전에')[1];
  for (const [en, ko] of TEST_SETS.flat()) assert.ok(!check.includes(ko.replace(/다$/, '')), ko);
});

// 22판: 게임은 늘 stream: true를 보내요. gpt-oss면 흘려 받기 없이 한 번에 받아 JSON으로 답해요 (Nemotron이 2026-11-20에 내려감)
test('story server v22: stream with gpt-oss is answered in one piece (JSON), not refused', async () => {
  const w = await load();
  const { env, calls } = fakeEnv({ output_text: '{"groups":[{"scene":"부엌","words":[{"word":"mix"}]}],"leftover":[]}' });
  const r = await w.fetch(req({ words: DECK, effort: 'medium', size: 4, story: true, stream: true, model: '@cf/openai/gpt-oss-120b' }, { url: 'https://s.example/group' }), env);
  assert.equal(r.status, 200);
  assert.match(r.headers.get('content-type'), /application\/json/);
  const j = await r.json();
  assert.match(j.text, /"groups"/);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].input.stream, undefined);
  assert.ok(calls[0].input.instructions && calls[0].input.input, 'Responses 꼴');
});

// 46판 (2027-01-01): 단어를 고르는 줄에서 '더 흔한 말이 먼저 떠오르면 남겨요'. 점검표 항목은 그대로 5개예요
test('story server v46: an awkward word is left out when choosing, the checklist does not grow', async () => {
  const { grouper, groupAsk } = (await load())._, sys = grouper(4, true), ask = groupAsk([['mix', '섞다', 'v.']], '', '', 4, false, true);
  assert.ok(sys.includes('더 흔한 말이 먼저 떠오르면 그 단어는 고르지 말고 다음 이야기로 남겨요'));
  assert.ok(/^5\. /m.test(ask) && !/^6\. /m.test(ask));
});

// 45판 (2026-12-31): 끝 괄호를 빠뜨린 답도 읽고, 이야기 한 편 꼴과 옛 묶음 목록 꼴을 모두 읽어요
test('story server v45: answers with the last brackets missing are still read; one-story and group-list answers both work', async () => {
  const { parseJSON, groupsOf } = (await load())._;
  const one = '{"scene":"s","title":"t","story":["민지는 \\"안녕\\" 했어요.","끝이에요."],"words":[{"word":"spill","event":"e"},{"word":"hide","event":"e"}]}';
  assert.equal(groupsOf(one).groups.length, 1);
  assert.equal(groupsOf('{"groups":[' + one + '],"leftover":["sing"]}').leftover[0], 'sing');
  // 44판 시험에서 나온 꼴: 맨 끝 ]} 가 빠짐
  assert.equal(groupsOf('{"groups":[' + one).groups[0].words.length, 2);
  assert.equal(groupsOf('```json\n{"groups":[' + one + '\n```').groups[0].title, 't');
  // 문장 가운데서 끊긴 답·엉뚱한 괄호는 읽지 않아요
  assert.equal(parseJSON('{"story":["민지는 갔'), null);
  assert.equal(parseJSON('{"a":[1}'), null);
  assert.equal(groupsOf('이야기를 못 썼어요'), null);
});

// 44판 (2026-12-30): 43판 판정 2/4 — 단어를 모두 보여 주고 가장 잘 어울리는 4개로 이야기 한 편만. leftover는 없고, 점검표는 5개 그대로
test('story server v44: a story ask picks the best four words for one group and one story', async () => {
  const w = await load();
  const g = w._.grouper(4, true);
  assert.match(g, /한 가지 일에 가장 잘 어울리는 단어 4개만 골라 묶음 하나를 만들고, 이야기 한 편을 써요/);
  // 45판: 이야기 한 편짜리 JSON 하나 (groups 목록이면 맨 끝 괄호를 자주 빠뜨렸어요)
  assert.match(g, /이야기 한 편을 JSON 하나로 써요/);
  assert.match(g, /words에는 고른 단어 4개를 모두 넣어요/);
  assert.ok(!/"groups"/.test(g));
  assert.match(g, /어려운 단어를 일부러 넣지 않고, 남은 단어로 묶음을 더 만들지 않아요/);
  assert.ok(!/leftover/.test(g) && !/leftover/.test(w._.groupAsk(DECK, null, null, 4, false, true)), 'leftover 없음');
  assert.ok(g.includes('```'), '답 꼴의 ``` 표시 금지 글이 그대로');
  assert.ok(g.length < 3300, '규칙 글이 짧아야 생각이 끝나요 (' + g.length + '자)');
  // 이야기 없이 묶기만 할 때는 예전 그대로 (남은 단어를 leftover로)
  assert.match(w._.grouper(4), /"leftover": \["어디에도 안 맞는 영어 단어"\]/);
  const check = w._.groupAsk(DECK.slice(0, 8), null, null, 4, false, true).split('답하기 전에')[1];
  assert.ok(/\n5\. /.test(check) && !/\n6\. /.test(check));
});

// 42·43판 (2026-12-30): 41판 판정 3/5 — 사용자: 수학 시간은 인격체가 아니라서 게으를 수 없다. 성격 뜻 낱말은 제목에서도 사람만 꾸며요,
// 성격과 다르게 행동하면 까닭 먼저 (있던 성격 줄 하나만 고침)
test('story server v43: personality words describe only a person (titles too), and acting against them needs a reason first', async () => {
  const w = await load();
  const g = w._.grouper(4, true), rules = g.slice(g.indexOf('story 쓰는 법'), g.indexOf('- 좋은 이야기'));
  assert.match(rules, /- 성격은 사람만 가질 수 있어요\. 그래서 성격 뜻 낱말은 제목에서도 '씩씩한 민지', '씩씩한 아이라서', '씩씩한 사람이라'처럼 사람을 꾸며 써요/);
  assert.match(rules, /'씩씩한 수업 시간', '씩씩한 눈으로', '씩씩한 나머지'처럼 쓰지 않아요/);
  assert.match(rules, /그 성격과 다르게 행동하게 되면 마음이 바뀐 까닭을 먼저 써요/);
  // 41판에서 배운 것: 점검표 조건은 늘리지 않아요 (5개 그대로)
  const check = w._.groupAsk(DECK.slice(0, 8), null, null, 4, false, true).split('답하기 전에')[1];
  assert.ok(/\n5\. /.test(check) && !/\n6\. /.test(check));
});

// 41판 (2026-12-24): 사용자 지시 — 앞 문장 까닭 규칙만 남기고 문장 수·길이, 날짜 꾸미기 금지, 대사, 군더더기 조건을 지워요
test('story server v41: only the why-rule stays; sentence count/length, date, dialogue and filler conditions are gone', async () => {
  const w = await load();
  const g = w._.grouper(4, true), ask = w._.groupAsk(DECK.slice(0, 8), null, null, 4, false, true);
  const check = ask.split('답하기 전에')[1];
  for (const re of [/6~10문장/, /단어 수 \+ 2/, /35자/, /한 문장에 한 가지 일/, /날짜·날·요일·시간/, /작은따옴표/, /'라고'로 받아요/, /앞 말에 맞게 대답/, /줄거리에 필요한 문장만/, /필요 없는 문장/, /단어를 쓰려고 끼운 문장/]) {
    assert.doesNotMatch(g, re, String(re));
    assert.doesNotMatch(ask, re, String(re));
  }
  assert.match(g, /단어 문장마다 "왜\?"의 답이 바로 앞 문장에 있어야 하고, 없으면 그 사이에 까닭 문장을 넣어요/);
  assert.match(check, /3\. 단어 문장마다 "왜\?"의 답이 바로 앞 문장에 있고/);
  assert.match(check, /1\. 첫 문장과 끝 문장에는 묶음의 단어가 없어요\./);
  assert.ok(/\n5\. /.test(check) && !/\n6\. /.test(check), '점검표 5개');
});

// 40판 (2026-12-23): 사용자가 정함 — 한 번만 물어 답까지 (다시 묻지 않기, 토큰을 더 써서라도)
test('story server v40: the checklist is read once and the answer must come in this one ask', async () => {
  const w = await load();
  const ask = w._.groupAsk(DECK.slice(0, 8), null, null, 4, false, true);
  assert.match(ask, /답하기 전에 묶음마다 점검해요 \(한 번만 봐요\. 아니면 그 문장만 고치고, 처음부터 다시 쓰지 않고 바로 답해요\):/);
  assert.match(ask, /다시 묻지 않아요\. 이번 답에 JSON을 끝까지 꼭 써요\)/);
});

// 38판 (2026-12-23): 37판(생각 low) 시험이 두 번 다 0편 → 사용자가 정함: 8단어씩 나눠 쓰기·생각 low·요청 글에 '생각은 짧게'
test('story server v38·v44: story grouping asks for short thinking and for one group with one story', async () => {
  const w = await load();
  const eight = DECK.slice(0, 8);
  const ask = w._.groupAsk(eight, null, null, 4, false, true);
  // 44판: 단어를 모두 보여 주고 묶음 하나·이야기 한 편만 (묶음은 1~2개는 없앰)
  assert.match(ask, /^요청 \(단어 8개 → 가장 잘 어울리는 4개로 묶음 하나, 이야기 한 편만\. 나머지 단어는 답에 쓰지 않아요\):/);
  assert.match(ask, /생각은 짧게, 이 차례로 한 번씩만 해요 \(다시 묻지 않아요\. 이번 답에 JSON을 끝까지 꼭 써요\):\n1\. 가장 잘 어울리는 단어 4개와 장면 하나를 정해요\. 정한 뒤에는 다른 묶음과 견주지 않아요\.\n2\. 문장을 한 번 쓰고, 아래 점검표로 한 번만 봐요\.\n3\. 맞지 않는 문장은 한 번만 고쳐요\. 그래도 어색한 단어는 단어장의 더 맞는 단어로 한 번만 바꿔요\.\n4\. 점검이 끝나면 남은 단어를 살피지 말고 바로 JSON을 써요\.\n규칙을 다시 읽거나 같은 문장을 여러 번 고쳐 쓰지 않아요\. 생각 글은 1,500자 안에서 끝내요\.\n답하기 전에/);
  // 이어 생각(notes)에도 붙어요. 이야기 없는 묶기에는 없어요
  assert.match(w._.groupAsk(eight, null, '메모', 4, false, true), /생각은 짧게, 이 차례로/);
  assert.doesNotMatch(w._.groupAsk(eight, null, null, 4, false, false), /생각은 짧게|1~2개/);
  assert.doesNotMatch(w._.groupAsk(DECK, null, null, 4, false, true), /1~2개/);
});

// 38판: 작은 묶기(12단어 이하)는 Qwen 글자 한도 8,000 (끝까지 가도 2,400 Neuron쯤), Qwen 기본 생각은 low (2026-12-22 사용자가 정함)
test('story server v38·v40: small /group asks get the full 12,000 tokens (one ask, no follow-up); qwen thinks low by default', async () => {
  const w = await load();
  const si = (words, path = '/group') => w._.streamInput(path, { words, model: '@cf/qwen/qwen3.8-27b', effort: 'low', size: 4, story: true });
  // 40판: 한 번만 물어 답까지 받아요 → 작은 묶기도 1만 2천 (39판의 3,000·8,000은 없앴어요)
  assert.equal(si(DECK.slice(0, 8)).max_tokens, 12000);
  assert.equal(si(DECK.slice(0, 12)).max_tokens, 12000);
  assert.equal(si(DECK.slice(0, 13)).max_tokens, 12000);
  const { env, calls } = fakeEnv({ choices: [{ message: { content: '{"groups":[],"leftover":[]}' } }] });
  await w.fetch(req({ words: DECK.slice(0, 8), size: 4, story: true }, { url: 'https://s.example/group' }), env);
  assert.equal(calls[0].input.max_tokens, 12000);
  assert.equal(calls[0].input.reasoning_effort, 'low');
});

// 37판 (2026-12-22): 사용자 판정 36판(생각 low) 6/7, 메모 — '게임을 발명했어요'가 정확한 쓰임인지 모르겠어요 (보기 말: 처방하다)
test('story server v37: each meaning word gets a partner as common as in dictionary examples; otherwise the scene changes, not the word', async () => {
  const w = await load();
  const g = w._.grouper(4, true);
  const rules = g.slice(g.indexOf('story 쓰는 법'), g.indexOf('- 좋은 이야기'));
  assert.match(rules, /뜻 낱말마다 짝지은 말이 국어사전 예문에 나올 만큼 흔한 짝인지 따져 봐요/);
  assert.match(rules, /흔한 짝이 아니면 뜻 낱말은 그대로 두고, 그 낱말이 실제로 쓰이는 대상이 나오게 장면을 바꿔요/);
  const check = w._.groupAsk(DECK, null, null, 4, false, true).split('답하기 전에')[1];
  assert.match(check, /5\. 뜻 낱말이 상황과 한국어 짝에 맞고\(사전 예문처럼 흔한 짝, 더 흔한 말로 바꿔 읽어도 낫지 않아요\)/);
});

// 36판 (2026-12-22): 사용자 판정 35판 6/7, 메모 — 일기에 ''친구가 잘못했어' 하고 자기 의견을 썼어요'가 어색해요 (보기 말: 제안하다·일기)
test('story server v36: words for stating views go where people really exchange views; written words take 라고', async () => {
  const w = await load();
  const g = w._.grouper(4, true);
  const rules = g.slice(g.indexOf('story 쓰는 법'), g.indexOf('- 좋은 이야기'));
  assert.match(rules, /생각을 밝히는 뜻 낱말은 여럿이 무엇을 정하거나 물을 때처럼 정말로 생각을 주고받는 자리에 써요/);
  assert.match(rules, /혼자 쓰는 일기나 혼잣말에는 쓰지 않아요/);
  // 41판: 대사 규칙('라고' 포함)은 사용자 지시로 지웠어요. 생각을 밝히는 뜻 낱말 규칙(낱말 쓰임)은 그대로예요
});

// 35판 (2026-12-21): 34판이 두 번 다 0편(생각만 하다 끊김)이라 사용자가 '규칙 줄인 35판'을 골랐어요.
// 23~34판 규칙을 합쳐 짧게 다시 썼어요 (메모로 정한 내용은 그대로). 25~34판 시험의 옛 문구 대신, 메모마다 그 뜻이 남았는지와 길이를 봐요.
test('story server v35: short rules keep every rule the user set by memo, and stay short', async () => {
  const w = await load();
  const g = w._.grouper(4, true);
  const rules = g.slice(g.indexOf('story 쓰는 법'), g.indexOf('- 좋은 이야기'));
  for (const re of [
    /- 첫 문장은 누가 어디서 무엇을 하다가 무슨 일이 생겼는지/, /첫 문장과 끝 문장에는 단어를 쓰지 않아요/, // 25판 (문장 수는 41판에서 지움)
    /단어 문장마다 "왜\?"의 답이 바로 앞 문장에 있어야 하고, 없으면 그 사이에 까닭 문장을 넣어요/, // 33·34판
    /앞 문장과 그 문장만 읽어도 뜻 낱말의 뜻을 짐작할 수 있게 말이나 행동으로 보여 줘요/, // 33판
    /낫거나 풀리는 결과 앞에는 그렇게 되게 한 일/, /대답·반응 앞에는 그것을 부른 말/, /새 물건과 꾸미는 뜻 낱말\(깨끗한·따뜻한\) 앞에는 그렇게 된 까닭/, // 27·30·32판
    /약속·계획처럼 정하는 일 앞에는 정하게 된 문제, 성격 뜻 낱말 앞에는 그 성격이 드러날 일/, /곳·때가 바뀌면 바뀐 것을 먼저 써요/, // 34·30판
    /그 성격이 정말 그 행동을 하게 만들 때만 까닭으로/, /짐작은 '~ㄹ 거라고'로 쓰고 뒤에서 맞았는지/, /까닭을 '어떤 이유로'처럼 흐릿하게 넘기지 않아요/, // 33·32판
    /앞에서 정한 사실과 어긋나는 문장은 쓰지 않아요/, // 25판 (군더더기 금지는 41판에서 지움)
    /아이에게 실제로 자주 일어나는 일만/, /집·학교에서 만들 수 있는 작은 것/, /가게에서 이미 파는 물건을 처음 만든 것처럼 쓰지 않아요/, // 25·26·31판
    /받은 뜻 낱말 그대로 넣어요/, /끝\(어미\)만 바꿔요/, /조사나 '못'을 끼우거나, '-어지다'를 붙이거나, '~의'를 빼거나\('최초의 비행기'\), 품사를 바꾸지 않아요/, // 29판
    /한국어에서 실제로 쓰는 짝과 써요/ // 26·27판 (날짜 꾸미기 금지·대사 규칙은 41판에서 지움)
  ]) assert.match(rules, re);
  assert.ok(rules.length < 2200, '규칙 글이 다시 길어졌어요 (' + rules.length + '자): 생각이 1만 2천 토큰을 넘으면 답이 안 나와요 (34판)');
  const check = w._.groupAsk(DECK, null, null, 4, false, true).split('답하기 전에')[1];
  assert.match(check, /3\. 단어 문장마다 "왜\?"의 답이 바로 앞 문장에 있고, 두 문장만 읽어도 뜻을 짐작할 수 있어요/);
  assert.match(check, /5\. 뜻 낱말이 상황과 한국어 짝에 맞고\(사전 예문처럼 흔한 짝, 더 흔한 말로 바꿔 읽어도 낫지 않아요\), 아이에게 자주 일어나는 일이에요\.\n답:$/);
  assert.ok(!/\n6\. /.test(check) && check.length < 700, '점검표는 5개까지 짧게 (41판)');
});

// 24판 (2026-11-28): 사용자 판정 메모(11-27)로 고친 이야기 규칙 — 규칙 글에도 시험 단어를 쓰지 않아요
test('story server v24: story rules — linking words only for real causes, one named person, fitting words, no needless lines', async () => {
  const w = await load();
  const g = w._.grouper(4, true);
  assert.match(g, /잇는 말\(그래서·그런데·그러자·하지만·그 바람에\)은 정말 까닭이거나 뜻밖의 일일 때만 써요/);
  assert.match(g, /이름이 있는 사람은 주인공 한 명뿐/);
  assert.match(g, /뜻 낱말은 상황에 꼭 맞게/);
  // '줄거리에 필요한 문장만'(군더더기 금지)은 41판에서 사용자 지시로 지웠어요
  assert.match(g, /갑자기 풀리지 않아요/);
  const check = w._.groupAsk(DECK, null, null, 4, false, true).split('답하기 전에')[1];
  assert.match(check, /4\. [^\n]*이름이 있는 사람은 주인공 한 명/);
  const { TEST_SETS } = require('../../tools/finetune/v3/check.cjs');
  const rules = g.slice(g.indexOf('story 쓰는 법'), g.indexOf('- 좋은 이야기'));
  for (const [en, ko] of TEST_SETS.flat()) {
    assert.ok(!new RegExp('\\b' + en + '\\b', 'i').test(rules), en);
    assert.ok(!rules.includes(ko.replace(/다$/, '')), ko);
  }
});

// 21판 (2026-11-19): 20판 후보가 일을 늘어놓기만 해서 — problem 먼저, 잇는 말, 다른 사람이 움직이게, 좋은 예·나쁜 예, 한국어만
test('story server v21: /group story asks for a problem first and a cause-and-effect chain', () => {
  const w = require('node:module').createRequire(__filename);
  return load().then(W => {
    const g = W._.grouper(4, true);
    assert.match(g, /"problem": "주인공이 바라는 것이나 생긴 문제 한 문장"/);
    assert.match(g, /그래서·그런데·그러자·하지만/);
    assert.match(g, /필요하면 엄마·친구가 말하거나 도와서 다음 일이 생기게/);
    assert.match(g, /나쁜 이야기: .*늘어놓기만/);
    assert.match(g, /영어 단어나 다른 나라 글자를 문장에 섞지 않아요/);
    // 좋은 예·나쁜 예에 시험 단어(영어·뜻)를 쓰지 않아요
    const { TEST_SETS } = w('../../tools/finetune/v3/check.cjs');
    const ex = g.slice(g.indexOf('- 좋은 이야기'), g.indexOf('- 누가·무엇을'));
    for (const [en, ko] of TEST_SETS.flat()) {
      assert.ok(!new RegExp('\\b' + en + '\\b', 'i').test(ex), en);
      assert.ok(!ex.includes(ko.replace(/다$/, '')), ko);
    }
  });
});
