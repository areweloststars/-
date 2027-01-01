// 이야기 서버로 만들기 (10-server-make.js): 이야기 한 편씩 모으기 → 사람이 고르기 → 고른 이야기만 게임에. 서버는 가짜 fetch로 흉내 내요.
const test = require('node:test');
const assert = require('node:assert');
const { bootPage } = require('./page.cjs');

const WORDS = [['mix', '섞다'], ['taste', '맛보다'], ['serve', '대접하다'], ['borrow', '빌리다'], ['repair', '수리하다'], ['protect', '보호하다'], ['quiet', '조용한'], ['solve', '풀다'], ['journey', '여행'], ['honest', '정직한']];
const sse = (content, reasoning) => 'data: ' + JSON.stringify({ choices: [{ delta: { content: content || '', reasoning: reasoning || '' } }] }) + '\n\ndata: ' + JSON.stringify({ usage: { neurons: 100 } }) + '\n\ndata: [DONE]\n';
const KITCHEN = ['민지는 부엌에서 간식을 만들기로 했어요.', '민지는 밀가루와 우유를 그릇에 넣고 섞었어요.', '그래서 숟가락으로 반죽을 조금 맛보았어요.', '부엌은 아주 조용한 곳이었어요.', '민지는 친구에게 간식을 대접했어요.', '둘은 맛있게 먹었어요.'];
const GROUPS = JSON.stringify({ groups: [
  { scene: '아이가 부엌에서 간식을 만든다.', title: '간식 만들기', story: KITCHEN, words: [{ word: 'mix', event: KITCHEN[1] }, { word: 'taste', event: KITCHEN[2] }, { word: 'serve', event: KITCHEN[4] }, { word: 'quiet', event: KITCHEN[3] }] },
  { scene: '아이가 빌린 책을 고친다.', title: '찢어진 책', story: ['준이는 도서관에 갔어요.', '준이는 책을 한 권 빌렸어요.', '그런데 책이 찢어져서 테이프로 수리했어요.', '준이는 책을 비닐로 싸서 보호했어요.', '그리고 과자를 조금 맛보았어요.', '책은 다시 깨끗해졌어요.'], words: ['borrow', 'repair', 'protect', 'taste'].map(word => ({ word })) },
  { scene: '세 단어뿐인 묶음', title: '셋', story: ['가', '나', '다', '라'], words: [{ word: 'solve' }, { word: 'journey' }, { word: 'honest' }] },
  { scene: '이야기에 단어가 빠진 묶음', title: '빠짐', story: ['하나는 길을 떠났어요.', '하나는 문제를 풀었어요.', '하나는 여행을 했어요.', '하나는 집에 왔어요.', '끝났어요.'], words: ['solve', 'journey', 'honest', 'borrow'].map(word => ({ word })) },
  { scene: '외국어가 섞인 묶음', title: '섞임', story: ['준이는 길을 떠났어요.', '준이는 문제를 풀었어요.', '그래서 여행을 했어요.', '준이는 정직한 아이였어요.', '준이는 책을 빌렸어요.', '준이는 sorriso 지었어요.'], words: ['solve', 'journey', 'honest', 'borrow'].map(word => ({ word })) },
  { scene: '모르는 단어가 든 묶음', words: [{ word: 'zebra', event: '얼룩말' }, { word: 'solve', event: '푼다' }] }
], leftover: ['journey'] });

// 서버 45판의 답: 이야기 한 편짜리 JSON 하나
const one = (title, story, words) => JSON.stringify({ scene: title, problem: '', title, story, words: words.map(word => ({ word, event: '' })) });
const ONE_KITCHEN = one('간식 만들기', KITCHEN, ['mix', 'taste', 'serve', 'quiet']);
const ONE_BOOK = one('찢어진 책', ['준이는 도서관에 갔어요.', '준이는 책을 한 권 빌렸어요.', '그런데 책이 찢어져서 테이프로 수리했어요.', '준이는 책을 비닐로 싸서 보호했어요.', '가방 속에서 책갈피도 찾았어요.', '책은 다시 깨끗해졌어요.'], ['borrow', 'repair', 'protect', 'find']);
const ONE_TRIP = one('기차 여행', ['하나는 아침 일찍 일어났어요.', '하나는 기차로 여행을 떠났어요.', '기차에서 어려운 문제를 풀었어요.', '옆자리 할머니를 도왔어요.', '하나는 정직한 아이라서 주운 지갑을 돌려주었어요.', '할머니가 웃었어요.'], ['journey', 'solve', 'help', 'honest']);
const MANY = WORDS.concat([['find', '찾다'], ['help', '돕다'], ['window', '창문'], ['river', '강'], ['climb', '오르다'], ['paint', '칠하다'], ['bridge', '다리'], ['cloud', '구름']]);

// 가짜 서버: calls에 받은 요청을 적고, plan(차례대로)의 답을 줘요
function fakeServer(p, plan) {
  const calls = [];
  p.window.fetch = async (url, opt) => {
    const body = JSON.parse(opt.body), step = plan[Math.min(calls.length, plan.length - 1)];
    calls.push({ url: String(url), auth: opt.headers.authorization, body });
    if (step.status) return { ok: false, status: step.status, headers: { get: () => 'application/json' }, json: async () => ({ error: 'x' }), text: async () => '' };
    if (step.json) return { ok: true, status: 200, headers: { get: () => 'application/json; charset=utf-8' }, json: async () => step.json, text: async () => JSON.stringify(step.json) };
    return { ok: true, status: 200, headers: { get: () => 'text/event-stream' }, text: async () => sse(step.content, step.reasoning), json: async () => ({}) };
  };
  return calls;
}
function setup(plan, list = WORDS) {
  const p = bootPage();
  p.run(`localStorage.setItem('wg-srv', JSON.stringify({ api: 'https://srv.example.test', token: 'test-token-1234' }))`);
  const calls = fakeServer(p, plan);
  p.run(`openMake(); MK.rows = ${JSON.stringify(list.map(([en, ko]) => ({ en, ko, pos: 'x' })))}; MK.name = '시험'; MK.step = 'review'; renderMake();`);
  return { p, calls };
}
const wait = async (p, cond, ms = 4000) => { for (let t = 0; t < ms; t += 20) { if (p.run(cond)) return; await new Promise(r => setTimeout(r, 20)); } throw new Error('기다리다 끝남: ' + cond); };

test('서버 주소·열쇠: https 주소만 받고 이 기기에만 저장해요', () => {
  const p = bootPage();
  assert.ok(p.run(`svSave('http://a.example.test', 'abcdefgh1234')`));
  assert.ok(p.run(`svSave('https://a.example.test', 'short')`));
  assert.strictEqual(p.run(`svSave('a.example.test/', 'abcdefgh1234')`), '');
  assert.deepStrictEqual(p.json(`svConf()`), { api: 'https://a.example.test', token: 'abcdefgh1234' });
  p.close();
});

test('이야기 후보: 4~5개짜리·단어가 모두 이야기에 든 것만 후보로 (옛 서버의 여러 묶음 답도 읽어요)', async () => {
  const { p, calls } = setup([{ content: GROUPS }]);
  p.run(`svCollect()`);
  await wait(p, `MK.step === 'srvpick'`);
  assert.strictEqual(calls.length, 1); // 두 묶음이 7단어를 써서 3단어만 남았어요 → 더 묻지 않아요
  assert.ok(calls.every(c => c.url === 'https://srv.example.test/group' && c.auth === 'Bearer test-token-1234'));
  assert.deepStrictEqual(Object.keys(calls[0].body).sort(), ['effort', 'size', 'story', 'stream', 'words']);
  assert.strictEqual(calls[0].body.story, true);
  assert.strictEqual(calls[0].body.size, 4);
  assert.strictEqual(calls[0].body.words.length, 10);
  assert.strictEqual(p.json(`SRV.cands.length`), 2);
  assert.strictEqual(p.document.querySelectorAll('#make .svcand').length, 2);
  // 후보 카드에 이야기 전체가 보이고, 단어 자리에 표시가 있어요
  const card = p.document.querySelector('#make .svcand[data-i="0"]');
  assert.strictEqual(card.querySelectorAll('.svstory > span').length, 6);
  assert.deepStrictEqual([...card.querySelectorAll('.svmark small')].map(x => x.textContent).sort(), ['mix', 'quiet', 'serve', 'taste']);
  assert.ok(card.textContent.includes('둘은 맛있게 먹었어요.'));
  // 첫 묶음을 고르면 단어(taste)가 겹치는 둘째 묶음은 고를 수 없어요
  p.document.querySelector('#make .svcand[data-i="0"]').click();
  assert.ok(p.document.querySelector('#make .svcand[data-i="1"]').disabled);
  assert.ok(!p.document.querySelector('#make [data-mk="svmake"]').disabled);
  assert.deepStrictEqual(p.errors, []);
  p.close();
});

// 2026-12-30 사용자 판정 (서버 44·45판): 남은 단어를 모두 보여 주고 한 번에 이야기 한 편, 쓴 단어는 빼고 다시
test('한 편씩 묻기: 단어를 모두 보여 주고, 쓴 단어는 빼고 다시 물어요 (생각 low, 묻기마다 한 번만)', async () => {
  const { p, calls } = setup([{ content: ONE_KITCHEN }, { content: ONE_BOOK }, { content: ONE_TRIP }], MANY);
  assert.deepStrictEqual(p.json(`[5, 6, 9, 11, 12, 18, 31, 60].map(svPlan)`), [0, 1, 1, 1, 2, 3, 6, 6]);
  p.run(`svCollect()`);
  await wait(p, `MK.step === 'srvpick'`);
  assert.deepStrictEqual(calls.map(c => c.body.words.length), [18, 14, 10]);
  const shown = calls.map(c => c.body.words.map(w => w[0]));
  assert.ok(!shown[1].some(w => ['mix', 'taste', 'serve', 'quiet'].includes(w)));
  assert.ok(!shown[2].some(w => ['borrow', 'repair', 'protect', 'find'].includes(w)));
  assert.ok(calls.every(c => c.body.effort === 'low' && c.body.size === 4 && c.body.story === true && !('notes' in c.body)));
  assert.deepStrictEqual(p.json(`SRV.cands.map(g => g.title)`), ['간식 만들기', '찢어진 책', '기차 여행']);
  assert.ok(p.run(`MK.log[0].text`).includes('간식 만들기'));
  // 가짜 서버는 한 번에 100 Neuron이라고 답해요
  assert.strictEqual(p.json(`svUse().neurons`), 300);
  assert.deepStrictEqual(p.errors, []);
  p.close();
});

test('한 편씩 묻기: 맨 끝 괄호가 빠진 답도 읽고, 단어가 40개를 넘으면 40개만 보여 줘요', async () => {
  const a = setup([{ content: ONE_KITCHEN.slice(0, -2) }]);
  a.p.run(`svCollect()`);
  await wait(a.p, `MK.step === 'srvpick'`);
  assert.strictEqual(a.p.json(`SRV.cands.length`), 1);
  a.p.close();
  const many = MANY.concat(Array.from({ length: 32 }, (_, i) => ['word' + 'abcdefghij'[i % 10] + 'klmn'[Math.floor(i / 10)], `뜻${i}`]));
  const b = setup([{ content: '', reasoning: '생각만' }], many);
  b.p.run(`svCollect()`);
  await wait(b.p, `MK.step === 'review'`);
  assert.deepStrictEqual(b.calls.map(c => c.body.words.length), [40, 25]);
  b.p.close();
});

test('답을 못 받으면: 다시 묻지 않고 다음 한 번은 남은 단어의 절반만, 두 번 못 받으면 멈춰요', async () => {
  const { p, calls } = setup([{ content: '', reasoning: '부엌 이야기를 생각하는 중' }], MANY);
  p.run(`svCollect()`);
  await wait(p, `MK.step === 'review'`);
  assert.deepStrictEqual(calls.map(c => c.body.words.length), [18, 9]);
  assert.ok(calls.every(c => !('notes' in c.body)));
  assert.ok(p.run(`MK.err`).includes('쓸 수 있는 이야기를 주지 않았어요'));
  p.close();
  // 한 번 못 받아도 다음 묻기로 이어 가요: 18 → (못 받음) 절반 9 → 14. 받지 못한 이야기가 있었다고 알려 줘요
  const b = setup([{ status: 502 }, { content: ONE_KITCHEN }, { content: ONE_TRIP }, { content: ONE_TRIP }], MANY); // 끝은 이미 쓴 단어로 쓴 답 → 쓸모없는 답
  b.p.run(`Math.random = () => 0.999`); // 섞기가 차례를 바꾸지 않게 → 뒤쪽 절반에 무엇이 있는지 정해 둬요
  b.p.run(`MK.rows = MK.rows.slice(4, 6).concat(MK.rows.slice(7), MK.rows.slice(0, 4), MK.rows.slice(6, 7))`); // 부엌 단어 넷이 뒤쪽에
  b.p.run(`svCollect()`);
  await wait(b.p, `MK.step === 'srvpick'`);
  assert.deepStrictEqual(b.calls.map(c => c.body.words.length), [18, 9, 14, 10]);
  assert.ok(['mix', 'taste', 'serve', 'quiet'].every(w => b.calls[1].body.words.some(x => x[0] === w)));
  assert.deepStrictEqual(b.p.json(`SRV.cands.map(g => g.title)`), ['간식 만들기', '기차 여행']);
  assert.ok(b.p.run(`SRV.note`).includes('답을 받지 못한 이야기가 있어서'));
  b.p.close();
  // 단어가 적을 때: 10개면 8개로 한 번 더, 8개면 똑같은 단어라서 더 묻지 않아요
  for (const [n, want] of [[10, [10, 8]], [8, [8]]]) {
    const c = setup([{ content: '', reasoning: '생각만' }], MANY.slice(0, n));
    c.p.run(`svCollect()`);
    await wait(c.p, `MK.step === 'review'`);
    assert.deepStrictEqual(c.calls.map(x => x.body.words.length), want);
    c.p.close();
  }
});

// 2027-01-01 검토에서 찾은 것: 서버는 한 단어라도 꼴이 어긋나면 단어장 전체를 거절해요 (영어 40자·뜻 30자)
test('서버가 받지 않는 단어: 긴 뜻은 쉼표에서 잘라 보내고, 다른 글자가 든 영어는 빼고 물어요', async () => {
  const LONG = '찾다, 발견하다, 알아내다, 깨닫다, 구하다, 얻다, 판결하다, 느끼다, 생각하다';
  const list = WORDS.concat([['find', LONG], ['café', '카페'], ['help', '돕다']]);
  const { p, calls } = setup([{ content: ONE_KITCHEN }, { status: 429 }], list);
  p.run(`svCollect()`);
  await wait(p, `MK.step === 'srvpick' || MK.step === 'review'`);
  const sent = calls[0].body.words, find = sent.find(w => w[0] === 'find');
  assert.strictEqual(sent.length, 12);
  assert.ok(!sent.some(w => w[0] === 'café'));
  assert.ok(find[1].length <= 30 && LONG.startsWith(find[1]) && !/[, ]$/.test(find[1]), find[1]);
  const m = await import('../../server/story-worker/worker.mjs'), _ = m._ || m.default._;
  assert.strictEqual(_.readBody('/group', calls[0].body, false).err, undefined); // 진짜 서버의 검사를 통과해요
  assert.ok(_.readBody('/group', { ...calls[0].body, words: [...sent, ['find it', LONG, 'x']] }, false).err); // 자르지 않으면 서버가 통째로 거절해요
  p.close();
});

test('한도에 닿았을 때: 받아 둔 이야기와 고른 것이 지워지지 않아요', async () => {
  const { p, calls } = setup([{ content: ONE_KITCHEN }, { status: 429 }], MANY);
  p.run(`svCollect()`);
  await wait(p, `MK.step === 'srvpick'`);
  p.document.querySelector('#make .svcand[data-i="0"]').click();
  p.run(`localStorage.setItem('wg-srv-use', JSON.stringify([[Date.now() - 1000, 7000]]))`);
  p.run(`MK.step = 'review'; MK.rows[5].ko = '아주 조용한'; renderMake(); svCollect()`);
  assert.strictEqual(calls.length, 2);
  assert.ok(p.run(`MK.err`).includes('무료 한도에 거의 닿아서'));
  assert.deepStrictEqual(p.json(`[SRV.cands.length, [...SRV.picked]]`), [1, [0]]);
  // 저장 공간이 없어도 이번 화면에서는 세요
  p.run(`localStorage.removeItem('wg-srv-use'); Storage.prototype.setItem = () => { throw new Error('가득'); }; svUseAdd(4000); svUseAdd(3000)`);
  assert.strictEqual(p.json(`svUse().neurons`), 7000);
  p.close();
});

test('언제 다시 할 수 있는지: 10분으로 올리다가 자정을 넘겨도 날이 맞아요', () => {
  const p = bootPage();
  const at = (now, t) => p.run(`(() => { const D = Date, n = new D(${now}).getTime(); globalThis.Date = class extends D { constructor(...a) { a.length ? super(...a) : super(n); } static now() { return n; } }; try { return svWhen(new D(${t}).getTime()); } finally { globalThis.Date = D; } })()`);
  assert.strictEqual(at('2027, 0, 1, 14, 5', '2027, 0, 1, 15, 12'), '오늘 오후 3시 20분');
  assert.strictEqual(at('2027, 0, 1, 14, 5', '2027, 0, 2, 9, 0'), '내일 오전 9시');
  assert.strictEqual(at('2027, 0, 1, 23, 55', '2027, 0, 2, 23, 54'), '모레 오전 12시');
  p.close();
});

test('이야기 더 만들기: 고른 이야기의 단어는 빼고 묻고, 같은 단어라도 다른 이야기면 새 후보예요', async () => {
  const KITCHEN2 = one('간식 나누기', ['민지는 집에서 심심했어요.'].concat(KITCHEN.slice(1)), ['mix', 'taste', 'serve', 'quiet']);
  const { p, calls } = setup([{ content: ONE_KITCHEN }, { status: 429 }, { content: KITCHEN2 }, { status: 429 }, { content: ONE_BOOK }, { status: 429 }], MANY);
  p.run(`svCollect()`);
  await wait(p, `MK.step === 'srvpick'`);
  p.document.querySelector('#make [data-mk="svmore"]').click();
  await wait(p, `MK.step === 'srvpick' && SRV.cands.length === 2`);
  assert.strictEqual(calls[2].body.words.length, 18); // 아직 고른 이야기가 없어서 모두
  p.document.querySelector('#make .svcand[data-i="1"]').click();
  assert.ok(p.document.querySelector('#make [data-mk="svmore"]').textContent.includes('고르지 않은 단어로'));
  p.document.querySelector('#make [data-mk="svmore"]').click();
  await wait(p, `MK.step === 'srvpick' && SRV.cands.length === 3`);
  assert.strictEqual(calls[4].body.words.length, 14);
  assert.ok(!calls[4].body.words.some(w => ['mix', 'taste', 'serve', 'quiet'].includes(w[0])));
  assert.deepStrictEqual(p.json(`[...SRV.picked]`), [1]);
  p.close();
});

test('고른 이야기가 그대로 에피소드로: 서버를 더 부르지 않고, 고르지 않은 단어는 이야기 없이 넣어요', async () => {
  const { p, calls } = setup([{ content: ONE_KITCHEN }]);
  p.run(`svCollect()`);
  await wait(p, `MK.step === 'srvpick'`);
  p.document.querySelector('#make .svcand[data-i="0"]').click();
  p.document.querySelector('#make [data-mk="svmake"]').click();
  await wait(p, `MK.step === 'done'`);
  assert.strictEqual(calls.length, 1);
  assert.ok(calls.every(c => c.url.endsWith('/group')));
  const d = p.json(`MK.deck`);
  assert.strictEqual(Object.keys(d.words).length, 10);
  assert.strictEqual(d.scenes[0].title, '간식 만들기');
  assert.deepStrictEqual(d.scenes[0].words.slice().sort(), ['mix', 'quiet', 'serve', 'taste']);
  assert.deepStrictEqual(d.scenes[0].lines.map(l => l.replace(/\{[^|]+\|([^}]+)\}/g, '$1')), KITCHEN);
  for (const en of ['mix', 'taste', 'serve', 'quiet']) assert.ok(d.scenes[0].lines.some(l => l.includes('{' + en + '|')), en);
  // 나머지 6단어는 이야기 없는 단어 미션
  assert.deepStrictEqual(d.scenes.slice(1).flatMap(s => s.words).sort(), ['borrow', 'honest', 'journey', 'protect', 'repair', 'solve']);
  assert.ok(d.scenes[1].title.startsWith('단어 미션'));
  assert.deepStrictEqual(p.errors, []);
  p.close();
});

test('무료 한도(429): 이야기를 못 받았으면 확인 화면으로, 받은 이야기가 있으면 그것으로 고르게 해요', async () => {
  const a = setup([{ status: 429 }]);
  a.p.run(`svCollect()`);
  await wait(a.p, `MK.step === 'review'`);
  assert.strictEqual(a.calls.length, 1);
  assert.ok(a.p.run(`MK.err`).includes('무료 한도'));
  a.p.close();
  const b = setup([{ content: ONE_KITCHEN }, { status: 429 }], MANY);
  b.p.run(`svCollect()`);
  await wait(b.p, `MK.step === 'srvpick'`);
  assert.strictEqual(b.calls.length, 2);
  assert.strictEqual(b.p.json(`SRV.cands.length`), 1);
  assert.ok(b.p.run(`SRV.note`).includes('무료 한도'));
  b.p.close();
});

// 서버 22판: gpt-oss는 흘려 받기 없이 한 번에 JSON으로 답해요 (Nemotron이 2026-11-20에 내려감) → 게임은 그 꼴도 읽어요
test('이야기 후보: 서버가 흘려 받기 대신 JSON 한 번으로 답해도 후보를 보여 줘요', async () => {
  const { p, calls } = setup([{ json: { model: '@cf/openai/gpt-oss-120b', text: GROUPS, steps: [] } }]);
  p.run(`svCollect()`);
  await wait(p, `MK.step === 'srvpick'`);
  assert.strictEqual(calls.length, 1);
  assert.strictEqual(calls[0].body.stream, true);
  assert.strictEqual(p.json(`SRV.cands.length`), 2);
  assert.deepStrictEqual(p.errors, []);
  p.close();
});

// 무료 한도는 아침에 새로 차지 않고 지난 24시간 합으로 막혀요 (2026-12-31에 잼)
test('무료 한도 지키기: 지난 24시간 동안 쓴 양에 한 번의 최악 값을 더해 9,500을 넘으면 묻지 않고, 언제 다시 할 수 있는지 알려 줘요', async () => {
  const H = 3600e3, use = list => `localStorage.setItem('wg-srv-use', JSON.stringify(${list}))`;
  const a = setup([{ content: ONE_KITCHEN }]);
  a.p.run(use(`[[Date.now() - 23 * ${H}, 4000], [Date.now() - ${H}, 3200]]`));
  a.p.run(`svCollect()`);
  await wait(a.p, `MK.step === 'review'`);
  assert.strictEqual(a.calls.length, 0);
  assert.ok(a.p.run(`MK.err`).includes('무료 한도에 거의 닿아서 멈췄어요 (지난 24시간 동안 이 기기에서 쓴 양 약 7,200'));
  // 23시간 전에 쓴 4,000이 빠지는 1시간 뒤부터 할 수 있어요
  assert.ok(Math.abs(a.p.json(`svFreeAt() - Date.now()`) - H) < 5000);
  assert.ok(/(오늘|내일) (오전|오후) \d+시( \d0분)? 뒤에/.test(a.p.run(`MK.err`)), a.p.run(`MK.err`));
  await new Promise(r => setTimeout(r, 60)); // 화면 그리기(AI 상태 줄)가 끝난 뒤에 닫아요
  a.p.close();
  // 24시간이 지난 것은 세지 않아요
  const b = setup([{ content: ONE_KITCHEN }]);
  b.p.run(use(`[[Date.now() - 25 * ${H}, 9999]]`));
  b.p.run(`svCollect()`);
  await wait(b.p, `MK.step === 'srvpick'`);
  assert.strictEqual(b.calls.length, 1);
  assert.strictEqual(b.p.json(`svUse().neurons`), 100);
  b.p.close();
});
