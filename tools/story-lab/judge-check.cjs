// 판정 페이지 확인 (2026-12-17): 폰 폭 390에서 카드 수·뜻 표시 수·오류·가로 넘침, 누르면 세는지.
// 쓰기: node tools/story-lab/judge-check.cjs <judge-page.cjs가 쓴 파일> [카드 수]
// 플랫폼 밖에서 열면 db가 없어서 '저장되지 않아요' 안내가 보여야 해요 (정상).
const fs = require('fs');
const { chromium } = require('playwright');
const [file, want] = process.argv.slice(2);
if (!file) { console.error('쓰기: node tools/story-lab/judge-check.cjs <파일> [카드 수]'); process.exit(2); }
(async () => {
  const b = await chromium.launch();
  const pg = await b.newPage({ viewport: { width: 390, height: 844 } });
  const errors = [];
  pg.on('pageerror', e => errors.push(e.message));
  pg.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  const html = fs.readFileSync(file, 'utf8');
  // 2026-12-23: 페이지가 이제 온전한 문서예요 (claude-artifacts 서버는 <!DOCTYPE html>로 시작해야 받아요). 옛 조각 꼴이면 감싸요
  await pg.setContent(/^<!DOCTYPE html>/i.test(html) ? html : '<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body>' + html + '</body></html>');
  await pg.waitForTimeout(600);
  const r = await pg.evaluate(() => ({
    cards: document.querySelectorAll('.svcand').length,
    marks: document.querySelectorAll('.svmark').length,
    scrollW: document.documentElement.scrollWidth,
    warn: !document.getElementById('warn').hidden
  }));
  if (r.cards) await pg.click('.svcand .vb.g');
  r.count = (await pg.textContent('#count')).replace(/\s+/g, ' ').trim();
  r.errors = errors;
  console.log(JSON.stringify(r));
  await b.close();
  const bad = errors.length || r.scrollW > 390 || !r.cards || (want && r.cards !== Number(want)) || !/좋아 1/.test(r.count);
  if (bad) { console.error('확인 실패'); process.exit(1); }
})();
