#!/bin/bash
# 저장소의 이야기 서버(지금 판)를 시험 서버(wg-story-lab)에 올려 Qwen 3.8 27B 생각 보통으로 한 판만 받고, 시험 서버를 지워요.
# (2026-12-17: 예전 scratch의 runone.sh를 저장소로 옮겼어요. 컨테이너가 바뀌면 scratch가 사라져요)
# 쓰기: bash tools/story-lab/runone.sh <이름>   (예: v45-1, 백그라운드로 45분까지)
# - HOURS: 쓴 양을 셀 지난 시간 (기본 24). 2026-12-31: 무료 한도는 오전 9시에 새로 차지 않고 지난 24시간 합으로 막혔어요
#   (12-30 밤 6,522 + 12-31 오전 4,394 = 10,916에서 4006). 늘 24로 두어요.
# - EXTRA: 아직 사용 기록에 안 나온 양의 어림 (기본 0). 시험을 멈추고 바로 다시 받을 때 써요.
# - 쓴 양(지난 HOURS 시간)이 MAXUSED(기본 8,000, 2026-12-16 사용자가 정함)를 넘으면 하지 않아요.
#   WG_BUDGET = 9,500 − 쓴 양: 남은 양을 넘을 수 있으면 시험 도구가 묻지 않고 멈춰요.
# - Cloudflare API 열쇠는 클라우드 세션에서는 프록시가 넣어 줘요 (다른 곳에서는 CF_API_TOKEN). 저장소에 적지 않아요.
# - 시험 서버 열쇠(WG_TOKEN)는 그때마다 새로 만들어 저장소 밖 임시 폴더에만 두고, 끝나면 지워요.
# - 결과: tools/story-lab/grp-<이름>.json·.txt (eval-group.cjs), 실행 글: tools/story-lab/<이름>.log (모두 .gitignore)
# - 한 번에 한 편: ONE (기본 1, 2026-12-30 — 44판). 남은 단어를 모두 보여 주고 이야기 한 편씩, ASKS(기본 6)번까지.
#   ONE=0이면 아래 CHUNK로 나눠 써요 (43판까지의 서버에만 맞아요).
# - 나눠 쓰기: CHUNK (ONE=0일 때, 기본 8, 2026-12-23 사용자가 정함 — 38판). 한 번에 8단어쯤씩 /group을 물어요. CHUNK=0이면 31단어를 한 번에 (37판까지).
# - 한 번만 묻기: ONCE (기본 1, 2026-12-23 사용자가 정함 — 40판). 조각마다 한 번만 물어 답까지 받아요. ONCE=0이면 이어 생각·다시 쓰기도 해요.
# - 생각 깊이: EFFORT (기본 low). 2026-12-22 사용자가 생각 low 시험(6/7)을 보고 'low가 좋다'고 했어요. 보통은 EFFORT=medium.
set -u
NAME=${1:?이름을 주세요 (예: v34-1)}
cd "$(dirname "$0")/../.."
T=$(mktemp -d); trap 'rm -rf "$T"' EXIT
export NODE_USE_ENV_PROXY=1 NODE_EXTRA_CA_CERTS=${NODE_EXTRA_CA_CERTS:-/root/.ccr/ca-bundle.crt} NODE_NO_WARNINGS=1
API=https://api.cloudflare.com/client/v4; AUTH="Authorization: Bearer ${CF_API_TOKEN:-proxy-injected}"
V=$(sed -n 's/^const VERSION = \([0-9]*\);.*/\1/p' server/story-worker/worker.mjs); echo "worker v$V"
u=$(bash tools/finetune/v3/cf-usage.sh "${HOURS:-24}" 2>/dev/null | sed -n 's/.*합: 약 \([0-9,]*\).*/\1/p' | tr -d ',')
echo "지난 ${HOURS:-24}시간 사용: ${u:-?} Neuron (무료 한도는 지난 24시간 합)"
LIMIT=${MAXUSED:-8000}
{ [ -n "$u" ] && [ "$u" -le "$LIMIT" ]; } || { echo "STOP: 쓴 양이 $LIMIT을 넘었거나 알 수 없어서 이번에는 하지 않아요"; echo DONE; exit 0; }
# EXTRA (2026-12-30): 방금 멈춘 시험처럼 아직 사용 기록에 안 나온 양의 어림 (기록은 몇 분 늦게 들어와요)
export WG_BUDGET=$(( 9500 - u - ${EXTRA:-0} )); echo "이번 실행에 쓸 수 있는 것: $WG_BUDGET Neuron (하루 1만에서 여유 500을 두고)"
umask 077; python3 -c "import secrets;print(secrets.token_urlsafe(32),end='')" > "$T/lab.token"
WORKER_NAME=wg-story-lab bash server/story-worker/deploy.sh
ACC=$(curl -sS --max-time 30 -H "$AUTH" "$API/accounts" | python3 -c "import sys,json;r=json.load(sys.stdin).get('result') or [];print(r[0]['id'] if len(r)==1 else '')")
python3 -c "import json,sys;print(json.dumps({'name':'WG_TOKEN','text':open(sys.argv[1]).read(),'type':'secret_text'}))" "$T/lab.token" > "$T/lab.secret.json"
curl -sS --max-time 30 -X PUT -H "$AUTH" -H "Content-Type: application/json" --data @"$T/lab.secret.json" "$API/accounts/$ACC/workers/scripts/wg-story-lab/secrets" | python3 -c "import sys,json;j=json.load(sys.stdin);print('열쇠:', j.get('success'), j.get('errors') or '')"
rm -f "$T/lab.secret.json"
curl -sS --max-time 30 -X POST -H "$AUTH" -H "Content-Type: application/json" --data '{"enabled":true}' "$API/accounts/$ACC/workers/scripts/wg-story-lab/subdomain" | python3 -c "import sys,json;j=json.load(sys.stdin);print('주소 켜기:', j.get('success'), j.get('errors') or '')"
SUB=$(curl -sS --max-time 30 -H "$AUTH" "$API/accounts/$ACC/workers/subdomain" | python3 -c "import sys,json;print((json.load(sys.stdin).get('result') or {}).get('subdomain',''))")
LAB="https://wg-story-lab.$SUB.workers.dev"
ok=0; for i in $(seq 1 15); do sleep 10; R=$(curl -sS --max-time 20 "$LAB/?t=$RANDOM" 2>/dev/null); case "$R" in *"\"v\":$V"*) echo "시험 서버: $R"; ok=1; break;; esac; done
if [ $ok = 1 ]; then
  t0=$(date +%s); echo "== $NAME start $(date -u +%H:%M:%S)"
  WG_STORY="$LAB" WG_TOKEN="$(cat "$T/lab.token")" node tools/finetune/v3/eval-group.cjs "$NAME" --sets=6,7,8,9,10 --size=4 --model=@cf/qwen/qwen3.8-27b --effort="${EFFORT:-low}" $([ "${ONE:-1}" = 1 ] && echo "--one --asks=${ASKS:-6} --without=${WITHOUT:-}" || echo "--chunk=${CHUNK:-8}") $([ "${ONCE:-1}" = 1 ] && echo --once) --story --stories=0 \
    --title="단어장 B (시험 묶음 6~10, 31단어) · $NAME (서버 ${V}판, Qwen 3.8 27B 생각 ${EFFORT:-low}, $([ "${ONE:-1}" = 1 ] && echo '한 번에 한 편' || echo "${CHUNK:-8}단어씩"))" > "tools/story-lab/$NAME.log" 2>&1
  echo "== $NAME end $(( $(date +%s) - t0 ))s: $(tail -1 "tools/story-lab/grp-$NAME.txt" 2>/dev/null)"
else echo "시험 서버가 안 떠요"; fi
curl -sS --max-time 30 -X DELETE -H "$AUTH" "$API/accounts/$ACC/workers/scripts/wg-story-lab" | python3 -c "import sys,json;j=json.load(sys.stdin);print('시험 서버 지움:', j.get('success'), j.get('errors') or '')"
echo DONE
