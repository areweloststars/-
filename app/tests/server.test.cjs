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
  assert.equal(e4.calls[0].input.reasoning_effort, 'medium'); // 23판: Qwen 기본 생각은 보통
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

test('story server: Qwen 3.8 27B is the default (2026-11-25, Nemotron retired), thinking medium, always room to think', async () => {
  const w = await load();
  assert.deepEqual(await (await w.fetch(new Request('https://s.example/'), fakeEnv().env)).json(), { ok: true, v: 34 });
  const { env, calls } = fakeEnv();
  const j = await (await w.fetch(req({ words: WORDS }), env)).json();
  assert.equal(j.model, '@cf/qwen/qwen3.8-27b');
  assert.equal(j.effort, 'medium');
  assert.equal(calls[0].input.reasoning_effort, 'medium');
  assert.equal(calls[0].input.max_tokens, 12000);
  // Qwen은 생각 low여도 글자 한도를 넉넉히 (4천이면 생각에 다 써서 빈 답)
  await w.fetch(req({ words: WORDS, effort: 'low' }), env);
  assert.equal(calls[1].input.reasoning_effort, 'low');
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
  assert.match(usr(calls[0]), /답하기 전에 묶음마다 점검해요[\s\S]*story 문장 수 = 단어 수 \+ 2~5[\s\S]*"~어요"로 끝나요[\s\S]*\n답:$/);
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

// 34판 (2026-12-17): 사용자 판정 33판 4/7 메모 — 까닭이 불분명한 성격('~한 편이라 가기 싫었어요'), 설정 없이 갑자기 정한 일.
// 단어 문장마다 '왜?'의 답이 바로 앞 문장에, 정하는 일은 정하게 된 문제를 먼저, 성격 뜻 낱말은 드러날 일을 바로 앞에, 대사는 말한 사람과 함께 (보기 말: 수줍은·약속하다)
test('story server v34: every word line answers "why" in the line before, agreements come after the problem, traits after the situation, speakers named', async () => {
  const w = await load();
  const g = w._.grouper(4, true);
  assert.match(g, /단어 문장마다 '왜 이 일이 일어났지\?' 하고 물어봐요\. 그 답이 바로 앞 문장에 없으면/);
  assert.match(g, /약속·계획처럼 사람들이 정하는 일은 그것을 정하게 된 문제를 앞 문장에 먼저 써요/);
  assert.match(g, /그 성격이 드러날 일\(귀찮은 일·무서운 일·처음 해 보는 일\)을 바로 앞 문장에 먼저 써요/);
  assert.match(g, /말한 사람을 꼭 써요: 선생님이 '다음 주에 가자' 하고 말씀하셨어요\./);
  assert.match(g, /날짜·날·요일·시간을 꾸미지 않아요\. 사람이 한 말 안에서도 같아요\./);
  const rules = g.slice(g.indexOf('story 쓰는 법'), g.indexOf('- 좋은 이야기'));
  const why = rules.indexOf("'왜 이 일이 일어났지?'");
  assert.ok(why > rules.indexOf('뜻 낱말이 무슨 뜻인지 짐작할 수 있게') && why < rules.indexOf('아무 일로도 이어지지 않는 모습'), '34판 왜 묻기는 33판 단어 문장 규칙 바로 뒤에');
  assert.ok(rules.indexOf('그 성격이 드러날 일') > rules.indexOf('그 성격이 정말 그 행동을 하게 만드는지') && rules.indexOf('그 성격이 드러날 일') < rules.indexOf('사람들이 말을 주고받을 때'), '성격 규칙 안에');
  const check = w._.groupAsk(DECK, null, null, 4, false, true).split('답하기 전에')[1];
  assert.match(check, /앞의 말과 맞지 않는 대답이 없어요\.\n {3}단어 문장마다 '왜\?'의 답이 바로 앞 문장에 있어요\. 성격 뜻 낱말 앞에는 그 성격이 드러날 일이, 약속·계획처럼 정하는 일 앞에는 그것을 정하게 된 문제가 있어요\.\n6\. /);
  assert.match(check, /9\. 사람이 한 말은 작은따옴표로 묶었고, 누가 말했는지 나와요\./);
  assert.match(check, /꾸미지 않아요\. 대사 안에서도요\. story에서/);
});

// 33판 (2026-12-16): 사용자 판정 32판 1/7 메모 — 단어 문장 앞뒤가 이어지지 않고, 앞 문장으로 뜻을 짐작할 수 없고, 덧붙인 문장·맞지 않는 대답.
// 단어 4개면 잇는 문장을 하나밖에 못 넣던 문장 수(단어 수 + 1~3)를 2~5로 (앱은 10줄까지), 단어 문장은 앞 문장이 까닭·두 문장으로 뜻 짐작 (보기 말: 칭찬하다·낡은·꼼꼼한)
test('story server v33: room for linking lines, each word line follows from the line before and its meaning can be guessed, no stray lines', async () => {
  const w = await load();
  const g = w._.grouper(4, true);
  assert.match(g, /- 6~10문장이에요\. 첫 문장은/);
  assert.match(g, /단어 문장은 바로 앞 문장 때문에 일어나는 일이에요\. 그리고 앞 문장과 그 문장만 읽어도 뜻 낱말이 무슨 뜻인지 짐작할 수 있게 써요/);
  assert.match(g, /앞 단어 문장이 뒤 단어 문장의 까닭이어야 해요\. 아니면 그 사이에 까닭이 되는 문장을 하나 넣어요/);
  assert.match(g, /아무 일로도 이어지지 않는 모습\('손이 하얗게 되었어요'처럼 그냥 덧붙인 문장\)은 쓰지 않아요/);
  assert.match(g, /그 성격이 정말 그 행동을 하게 만드는지 봐요/);
  assert.match(g, /바로 앞에서 한 말에 맞는 대답을 해요\. 앞에서 이미 정한 것을 다시 묻거나/);
  const rules = g.slice(g.indexOf('story 쓰는 법'), g.indexOf('- 좋은 이야기'));
  assert.ok(rules.indexOf('뜻 낱말이 무슨 뜻인지 짐작할 수 있게') > rules.indexOf('가장 중요한 것') && rules.indexOf('뜻 낱말이 무슨 뜻인지 짐작할 수 있게') < rules.indexOf('잇는 말(그래서'), '33판 규칙은 가장 중요한 것 바로 뒤에');
  const check = w._.groupAsk(DECK, null, null, 4, false, true).split('답하기 전에')[1];
  assert.match(check, /1\. story 문장 수 = 단어 수 \+ 2~5예요/);
  assert.match(check, /5\. 모든 문장이 한 줄거리 안에 있어요[^\n]*\n {3}단어 문장마다 바로 앞 문장이 그 까닭이고, 앞 문장과 그 문장만 읽어도 뜻 낱말의 뜻을 짐작할 수 있어요\.\n {3}다음 일로 이어지지 않는 문장, 성격과 상관없는 '~한 편이라', 앞의 말과 맞지 않는 대답이 없어요\.\n/);
});

// 32판 (2026-12-16): 사용자 판정 31판 2/7 메모 — 앞 문장이 까닭이 아닌 꾸미는 말, 어색한 짐작, 흐릿한 까닭.
// 꾸미는 뜻 낱말이 말하는 모습은 바로 앞 문장이 까닭, 짐작은 '~ㄹ 거라고'로 쓰고 뒤에서 맞았는지, 까닭을 흐릿한 말로 넘기지 않기 (보기 말: 깨끗한·따뜻한·짐작하다·특별한)
test('story server v32: a describing word needs its cause in the line before, guesses are about what will happen, reasons are not vague', async () => {
  const w = await load();
  const g = w._.grouper(4, true);
  assert.match(g, /그때 모습\(깨끗한·따뜻한\)을 말할 때는, 그렇게 된 까닭이 바로 앞 문장에 있어야 해요/);
  assert.match(g, /앞 문장의 일이 그 모습을 만들지 않으면 그 자리에 쓰지 않아요/);
  assert.match(g, /앞일을 짐작하는 뜻 낱말은 무엇을 짐작했는지 '~ㄹ 거라고'처럼 앞으로 일어날 일로 분명하게 써요/);
  assert.match(g, /다음 문장들에서 그 짐작이 맞았는지 보여 줘요/);
  assert.match(g, /까닭은 '어떤 이유로'·'사정이 있어서'처럼 흐릿하게 넘기지 않고/);
  assert.match(g, /'이유'·'일'·'사정'처럼 속을 알 수 없는 낱말에 붙이지 않아요/);
  const rules = g.slice(g.indexOf('story 쓰는 법'), g.indexOf('- 좋은 이야기'));
  assert.ok(rules.indexOf('그렇게 된 까닭이 바로 앞 문장에') > rules.indexOf('어른이 하는 장사로 끝내지 않아요'), '32판 규칙은 31판 규칙 뒤, 좋은 이야기 바로 앞에');
  const check = w._.groupAsk(DECK, null, null, 4, false, true).split('답하기 전에')[1];
  assert.match(check, /꾸미지 않아요\. (?:대사 안에서도요\. )?story에서 '날짜'·'날'·'요일'·'시간' 바로 앞 낱말을 하나씩 찾아봤어요\.\n11\. /);
  assert.match(check, /12\. 꾸미는 뜻 낱말이 말하는 모습은 바로 앞 문장의 일 때문이에요\. 짐작한 것은 '~ㄹ 거라고' 꼴이고 뒤에서 맞았는지 나와요/);
  assert.match(check, /까닭을 '어떤 이유'·'사정'처럼 흐릿하게 쓰지 않았어요\.\n답:$/);
});

// 31판 (2026-12-15): 사용자 판정 30판 5/6, 별로 1편 메모 '상황이 어색' — 아이가 가게에서 이미 파는 물건을 처음 만든 것처럼 쓰고 친구들이 사겠다고 했어요.
// 아이가 새로 만드는 것은 집·학교에서 실제로 만들 수 있는 작은 것, 무엇으로 어떻게 만들었는지 한 문장, 장사로 끝내지 않기 (보기 말: 장갑·우산·종이컵 전화기·빨대 바람개비)
test('story server v31: what a child makes is something small a child can really make, not a shop item, and shown how', async () => {
  const w = await load();
  const g = w._.grouper(4, true);
  assert.match(g, /가게에서 이미 파는 물건\(장갑·우산\)을 아이가 처음 만든 것처럼 쓰지 않아요/);
  assert.match(g, /집이나 학교에서 실제로 만들 수 있는 작은 것\(종이컵 전화기·빨대 바람개비\)으로 쓰고/);
  assert.match(g, /무엇으로 어떻게 만들었는지 한 문장 보여 줘요/);
  assert.match(g, /어른이 하는 장사로 끝내지 않아요/);
  const rules = g.slice(g.indexOf('story 쓰는 법'), g.indexOf('- 좋은 이야기'));
  assert.ok(rules.indexOf('가게에서 이미 파는 물건') > rules.indexOf('날짜·날·요일·시간을 꾸미지 않아요'), '31판 규칙은 30판 규칙 뒤, 좋은 이야기 바로 앞에');
  const check = w._.groupAsk(DECK, null, null, 4, false, true).split('답하기 전에')[1];
  assert.match(check, /11\. 아이가 새로 만든 것은 집이나 학교에서 실제로 만들 수 있는 작은 것이고, 무엇으로 어떻게 만들었는지 나와요/);
  assert.match(check, /이미 가게에서 파는 물건을 처음 만든 것처럼 쓰지 않았어요\.\n12\. /);
});

// 30판 (2026-12-14): 사용자 판정 메모(29판 3/7) — 반응은 부른 말 뒤에, 곳·때가 바뀌면 먼저 쓰기, 새 물건·꾸미는 뜻 낱말은 까닭 뒤에,
// 성질을 나타내는 뜻 낱말로 날짜·날·요일·시간을 꾸미지 않기 (규칙 글에 시험 단어가 없는지는 24판 시험이 같이 봐요)
test('story server v30: reactions after what caused them, place changes stated, new things and describing words come with a reason, no describing words on dates', async () => {
  const w = await load();
  const g = w._.grouper(4, true);
  assert.match(g, /그렇게 하게 만든 말이나 일 바로 뒤에 써요/);
  assert.match(g, /묻기 전에 대답이나 반응을 쓰지 않아요/);
  assert.match(g, /곳이나 때가 바뀌면 바뀐 것을 먼저 한 문장으로 써요/);
  assert.match(g, /그 사이에 잇는 문장을 넣어요/);
  assert.match(g, /새 물건이 나올 때는 그 물건이 왜 필요한지 먼저 써요/);
  assert.match(g, /까닭 없이 갑자기 물건을 꺼내거나 꾸미는 말을 붙이지 않아요/);
  assert.match(g, /성질을 나타내는 뜻 낱말\(~한·~운·~인\)로 날짜·날·요일·시간을 꾸미지 않아요/);
  const rules = g.slice(g.indexOf('story 쓰는 법'), g.indexOf('- 좋은 이야기'));
  assert.ok(rules.indexOf('묻기 전에 대답이나 반응을') > rules.indexOf('한 문장에는 한 가지 일만'), '30판 규칙은 좋은 이야기 바로 앞에');
  const check = w._.groupAsk(DECK, null, null, 4, false, true).split('답하기 전에')[1];
  assert.match(check, /10\. 대답·반응 앞에 그것을 부른 말이나 일이 있어요/);
  assert.match(check, /성질을 나타내는 뜻 낱말이 날짜·날·요일·시간을 꾸미지 않아요\./);
});

// 29판 (2026-12-11): 사용자가 정함 — 뜻 낱말은 받은 꼴 그대로(딱딱해도), 끝만 바꿔요. 조사·'못' 끼우기, '-어지다'·'-어 오다', '~의' 빼기, 품사 바꾸기 없이
// (앱이 그 꼴을 못 찾아 후보가 빠지면 Neuron이 헛돌아요. 규칙 글에 시험 단어가 없는지는 24판 시험이 같이 봐요)
test('story server v29: meaning words keep the given form even when stiff, only the ending changes', async () => {
  const w = await load();
  const g = w._.grouper(4, true);
  assert.match(g, /뜻 낱말은 받은 꼴 그대로 써요\. 말이 조금 딱딱해져도 괜찮아요/);
  assert.match(g, /바꿀 수 있는 것은 끝\(어미\)뿐이에요/);
  assert.match(g, /낱말 사이에 조사나 '못'을 끼우지 않아요/);
  assert.match(g, /'-어지다'·'-어 오다'를 붙여 다른 꼴로 만들지 않아요/);
  assert.match(g, /'~의'를 그대로 두고 뒤에 이름 낱말을 써요/);
  assert.match(g, /품사도 바꾸지 않아요/);
  const check = w._.groupAsk(DECK, null, null, 4, false, true).split('답하기 전에')[1];
  assert.match(check, /2\. 단어 문장에는 받은 뜻 낱말을 그대로 써요[^\n]*\n {3}딱딱해도 받은 꼴 그대로예요: 사이에 조사나 '못'을 끼우거나, '-어지다'를 붙이거나, '~의'를 빼거나, 품사를 바꾸지 않았어요/);
});

// 28판 (2026-12-11): 사용자 판정 메모(27판 2/3) — 대사는 작은따옴표로·할 법한 말로, 한 문장에 한 가지 일만·35자 안 (규칙 글에 시험 단어가 없는지는 24판 시험이 같이 봐요)
test('story server v28: spoken words in single quotes, one thing per sentence, sentences within 35 characters', async () => {
  const w = await load();
  const g = w._.grouper(4, true);
  assert.match(g, /사람이 한 말을 그대로 옮길 때는 작은따옴표로 묶어요/);
  assert.match(g, /큰따옴표 대신 작은따옴표를 써요/);
  assert.match(g, /따옴표 없이 '동생이 나도 같이 갈래 하고 졸랐어요'처럼 쓰지 않아요/);
  assert.match(g, /그 사람이 그 상황에서 실제로 할 법한 짧고 분명한 말/);
  assert.match(g, /한 문장에는 한 가지 일만 써요/);
  assert.match(g, /한 문장은 35자 안이에요/);
  assert.ok(!g.includes('45자'), '한 문장 길이는 35자로 바뀌었어요');
  const check = w._.groupAsk(DECK, null, null, 4, false, true).split('답하기 전에')[1];
  assert.match(check, /9\. 사람이 한 말은 작은따옴표로 묶었고/);
  assert.match(check, /문장마다 한 가지 일만 있고 35자 안이에요/);
});

// 27판 (2026-12-11): 사용자 판정 메모(26판 3/5) — 결과 앞에 그렇게 되게 한 일, 영어가 아닌 한국어 짝 (규칙 글에 시험 단어가 없는지는 24판 시험이 같이 봐요)
test('story server v27: a change of state comes after what caused it, partners follow Korean usage rather than English', async () => {
  const w = await load();
  const g = w._.grouper(4, true);
  assert.match(g, /그렇게 되게 한 일을 바로 앞 줄에 먼저 써요/);
  assert.match(g, /결과만 갑자기 말하지 않아요/);
  assert.match(g, /무엇이 문제였는지 앞에서 눈에 보이게 보여 준 뒤/);
  assert.match(g, /뜻 낱말의 짝은 영어가 아니라 한국어에서 실제로 쓰는 짝을 따라요/);
  assert.match(g, /날짜와 짝짓지 말고 물건·도구·교통이 나오는 장면으로 써요/);
  const check = w._.groupAsk(DECK, null, null, 4, false, true).split('답하기 전에')[1];
  assert.match(check, /8\. 낫거나 풀리거나 고쳐지는 결과 바로 앞 줄에 그렇게 되게 한 일이 있어요/);
  assert.match(check, /영어를 옮긴 짝이 아니라 한국어에서 실제로 쓰는 짝이에요/);
});

// 26판 (2026-12-08): 사용자 판정 메모(25판 14/21) — 어울리는 짝·실생활 장면·아이들이 쓰는 말 (규칙 글에 시험 단어가 없는지는 24판 시험이 같이 봐요)
test('story server v26: meaning words with fitting partners and tools, everyday scenes, words children really use', async () => {
  const w = await load();
  const g = w._.grouper(4, true);
  assert.match(g, /뜻 낱말은 실제로 어울리는 짝\(대상·도구\)과 써요/);
  assert.match(g, /그 반대말도 쓸 수 있는 대상에 써요/);
  assert.match(g, /'시끄러운 책상'처럼 쓰지 않아요/);
  assert.match(g, /도구는 그 일에 실제로 쓰는 것이어야 해요/);
  assert.match(g, /실생활에서 자주 일어나는 장면을 골라요/);
  assert.match(g, /아이들이 실제로 쓰는 말로 써요/);
  const check = w._.groupAsk(DECK, null, null, 4, false, true).split('답하기 전에')[1];
  assert.match(check, /7\. 뜻 낱말이 실제로 어울리는 짝\(대상·도구\)과 쓰였고, 실생활에서 자주 일어나는 장면이에요/);
});

// 25판 (2026-12-04): 사용자 판정 메모(23판 3/13)로 더 고친 이야기 규칙 — 규칙 글에는 여전히 시험 단어가 없어요 (24판 시험이 같이 봐요)
test('story server v25: one storyline, no sentence squeezed in for a word, facts kept, real-life causes, natural Korean', async () => {
  const w = await load();
  const g = w._.grouper(4, true);
  assert.match(g, /단어 하나를 쓰려고 이야기와 상관없는 장면이나 문장을 갑자기 끼우지 않아요/);
  assert.match(g, /그 단어를 다른 묶음\(또는 leftover\)으로 보내요/);
  assert.match(g, /앞에서 정한 사실\(누가·왜·무엇을\)을 뒤에서 바꾸지 않아요/);
  assert.match(g, /아이에게 실제로 일어날 법한 일과 까닭만/);
  assert.match(g, /주어와 서술어가 맞는 자연스러운 한국어/);
  assert.match(g, /나오는 사람은 주인공과 꼭 필요한 한 사람까지만/);
  const check = w._.groupAsk(DECK, null, null, 4, false, true).split('답하기 전에')[1];
  assert.match(check, /5\. 모든 문장이 한 줄거리 안에 있어요/);
  assert.match(check, /앞에서 정한 사실과 어긋나는 문장이 없어요/);
});

// 24판 (2026-11-28): 사용자 판정 메모(11-27)로 고친 이야기 규칙 — 규칙 글에도 시험 단어를 쓰지 않아요
test('story server v24: story rules — linking words only for real causes, one named person, fitting words, no needless lines', async () => {
  const w = await load();
  const g = w._.grouper(4, true);
  assert.match(g, /까닭이 아닌 곳에 '그래서'나 '그 바람에'를 붙이면 어색해요/);
  assert.match(g, /모든 문장을 잇는 말로 시작하지 않아요/);
  assert.match(g, /이름이 있는 사람은 주인공 한 명뿐/);
  assert.match(g, /뜻 낱말은 그 상황에 꼭 맞게/);
  assert.match(g, /줄거리에 필요한 문장만/);
  assert.match(g, /갑자기 풀리지 않아요/);
  const check = w._.groupAsk(DECK, null, null, 4, false, true).split('답하기 전에')[1];
  assert.match(check, /6\. 이름이 있는 사람은 주인공 한 명/);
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
