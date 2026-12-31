#!/usr/bin/env bash
# Cloudflare 기록(GraphQL 분석)으로 Workers AI 사용량(Neuron)을 시간별·모델별로 보여 주고, 지난 24시간 합을 알려 줘요.
# 2026-11-28: 무료 한도(10,000)는 문서와 달리 "한국 오전 9시에 새로 참"이 아니라 넘긴 때부터 24시간쯤 막혔어요 → 시험 전에 이걸로 확인해요.
# 토큰: 클라우드 세션에서는 프록시가 api.cloudflare.com 요청에 넣어 줘요 (다른 곳은 CF_API_TOKEN). 계정 id는 그때그때 알아내고 적지 않아요.
# 쓰기: bash tools/finetune/v3/cf-usage.sh [지난 시간 수, 기본 48]
set -euo pipefail
H=${1:-48}
API=https://api.cloudflare.com/client/v4; AUTH="Authorization: Bearer ${CF_API_TOKEN:-proxy-injected}"
# 2026-12-31: 관리 API가 잠깐 429(요청이 잦음)를 줄 때가 있어요 → 30초씩 네 번까지 기다렸다 다시 물어요
ACC=
for try in 1 2 3 4 5; do
  ACC=$(curl -sS --max-time 30 -H "$AUTH" "$API/accounts" | python3 -c "import sys,json;r=json.load(sys.stdin).get('result') or [];print(r[0]['id'] if len(r)==1 else '')" || true)
  [ -n "$ACC" ] && break
  [ "$try" -lt 5 ] && sleep 30
done
[ -n "$ACC" ] || { echo "계정을 찾지 못했어요 (토큰을 확인해 주세요)"; exit 1; }
BODY=$(python3 - "$ACC" "$H" <<'PY'
import json, sys, datetime as dt
now = dt.datetime.now(dt.timezone.utc); frm = now - dt.timedelta(hours=int(sys.argv[2]))
q = '''query($acc:String!,$from:Time!,$to:Time!){viewer{accounts(filter:{accountTag:$acc}){
 ai: aiInferenceAdaptiveGroups(limit:1000,filter:{datetime_geq:$from,datetime_leq:$to},orderBy:[datetimeHour_ASC]){count dimensions{datetimeHour modelId} sum{totalNeurons}}}}}'''
f = lambda t: t.strftime('%Y-%m-%dT%H:%M:%SZ')
print(json.dumps({"query": q, "variables": {"acc": sys.argv[1], "from": f(frm), "to": f(now)}}))
PY
)
curl -sS --max-time 60 -X POST -H "$AUTH" -H "Content-Type: application/json" --data "$BODY" "$API/graphql" | python3 -c '
import json, sys, datetime as dt
j = json.load(sys.stdin)
if j.get("errors"): print("오류:", json.dumps(j["errors"], ensure_ascii=False)[:400]); sys.exit(1)
rows = j["data"]["viewer"]["accounts"][0]["ai"]
now = dt.datetime.now(dt.timezone.utc); last24 = 0
for r in rows:
    t = dt.datetime.fromisoformat(r["dimensions"]["datetimeHour"].replace("Z", "+00:00")); n = round(r["sum"]["totalNeurons"] or 0)
    kst = (t + dt.timedelta(hours=9)).strftime("%m-%d %H시")
    m = r["dimensions"]["modelId"]; c = r["count"]
    print(f"{kst}(한국) {m:<45} 요청 {c:>3} · {n:>6} Neuron")
    if now - t < dt.timedelta(hours=25): last24 += n
print(f"지난 24시간쯤(시간 단위로 셈) 합: 약 {last24:,} / 10,000 Neuron")'
