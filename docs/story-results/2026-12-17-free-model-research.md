# 무료 모델 조사 (2026-12-17)

사용자가 "Qwen 3.8 말고 더 새로 나온 무료 AI 모델이 있어? 요즘 중국 AI가 공개형으로 많이 발전했다고 해서" 하고 물어서 찾아봤어요.
12-16 기준으로 Cloudflare 문서와 변경 기록, OpenRouter·NVIDIA의 모델 목록 API, 각 회사 발표와 보도를 봤어요.
보도(2차 자료)에서 온 숫자는 '보도'라고 적었어요.

## 결론

- **Cloudflare 무료 요금제 안에서는 Qwen 3.8 27B보다 새롭고 나은 이야기 모델이 없어요.** 그래서 지금처럼 Qwen 3.8 27B를 써요.
- 새 중국 모델이 Cloudflare에 올라오기는 해요. DeepSeek V4.1 Flash 1214가 12-14에 올라왔고 GLM-5.3도 있어요.
  하지만 둘 다 **유료 요금제(Workers Paid, 한 달 5달러부터)에서만** 돼요. 돈이 드는 것은 쓰지 않으니 못 써요.
  Kimi K2.6·K2.7, GLM-5.2, GLM-5.3 Flash, DeepSeek V4 Flash·Pro는 11-20에 내려갔어요. Qwen 4는 아직 Cloudflare에 없어요.
- 중국 공개 모델은 2026년 하반기에 정말 많이 나왔어요. Kimi K3.1 Pro, DeepSeek V4.1 Flash, GLM-5.3·5.4, Qwen 3.8 최상위판·Qwen 4, MiniMax M4가 있어요.
  보도에 따르면 Artificial Analysis 지표에서 공개 모델 상위 10개가 모두 중국 연구소 모델이에요.
- 카드 없이 이 모델들을 **써 볼 수 있는** 곳이 두 군데 있어요. 하지만 둘 다 **시험·평가용**이고, 실제 앱 서버에는 쓸 수 없거나 조건이 불안해요.
  - NVIDIA API 카탈로그 무료 체험: 약관상 실제 서비스에는 쓰지 못하고, NVIDIA가 보낸 글과 답을 제품 개선에 써요.
  - OpenRouter 무료판: 하루 50번까지예요. 무료판은 예고 없이 사라지기도 해요.
- 한국어 이야기 실력을 견준 믿을 만한 자료는 없어요. 공개된 점수는 코딩·에이전트 위주예요. 그래서 고르는 기준은 여전히 사용자가 가리고 읽는 판정이에요.

## Cloudflare Workers AI 글 모델 (12-16 문서)

Neuron 값은 토큰 100만 개당이에요.

| 모델 | Cloudflare에 올라온 날 | 무료 요금제 | Neuron (입력 / 출력) | 메모 |
|---|---|---|---|---|
| **qwen3.8-27b** | 2026-08-17 | 됨 | 40,909 / 290,909 | 지금 기본. 11-05 공지에서 Cloudflare가 작은 모델 대체로 권함 |
| gemma-4-26b-a4b-it | 2026-04-04 | 됨 | 9,091 / 27,273 | 사용자 판정 4/10 (11-26) |
| gpt-oss-120b | 2025-08-05 | 됨 | 31,818 / 68,182 | 사용자 판정 1/14 (11-25) |
| glm-4.7-flash | 2026-02-13 | 됨 | 5,500 / 36,400 | 형식이 많이 틀림 (10-31) |
| llama-3.3-70b·llama-4-scout·mistral-small-3.1·gemma-sea-lion-v4-27b | 예전 | 됨 | — | 오래됐고 한국어가 약하거나, 묶음 요청에 빈 답 |
| deepseek-v4.1-flash-1214 | **2026-12-14** | **유료만** | 27,273 / 109,091 | 552B MoE (활성 8~16B), 생각 기본 high. 12-28부터 1017판 이름도 1214로 이어 줌 |
| glm-5.3 | 2026-08-28 | **유료만** ('Paid access required') | 127,273 / 400,000 | Z.ai 대표 모델 |
| inkling-2-small | 2026-11-12 | **유료만** | 27,273 / 90,909 | 미국 Thinking Machines, 594B MoE |

- 07-28 공지: 무거운 모델은 Workers Paid 요금제에서만 돼요. 무료 요금제로 부르면 403과 5035 오류가 나요.
- 11-20에 내려간 글 모델: kimi-k2.6, kimi-k2.7-code, glm-5.2, glm-5.3-flash, deepseek-v4-flash-0731, deepseek-v4-pro-0813,
  nemotron-3-120b-a12b(사용자가 10-31에 고른 모델), qwq-32b, qwen3-30b-a3b-fp8, deepseek-r1-distill-qwen-32b 등이에요.
- 12월에 새로 올라온 다른 모델: Clef 2(12-11), Clairic(10-19)은 값을 고르는 모델이라 이야기에 맞지 않아요.

## 2026년 하반기 중국 공개 모델

| 모델 | 나온 때 | 가중치 | 크기 | 무료로 써 볼 곳 |
|---|---|---|---|---|
| Kimi K3.1 Pro (Moonshot) | 10-23 발표, 11-04~05 가중치 (보도) | 공개, 자체 라이선스 | 2.8T MoE, 활성 104B (보도) | NVIDIA 체험 |
| DeepSeek V4.1 Flash 1214 | 12-14 | MIT (보도) | 552B MoE | 없음 (Cloudflare·OpenRouter 모두 유료) |
| GLM-5.3 (Z.ai) | 08월 | 공개, 자체 라이선스 (보도) | — | OpenRouter 무료판 (Decart, FP4로 줄인 판) |
| GLM-5.4 (Z.ai) | 12-02 API | 아직 없음 | — | 없음 |
| Qwen 3.8 최상위판 2.4T-A95B · 27B | 08월 | 공개 (27B는 Apache 2.0) | 2.4T MoE, 활성 95B (보도) / 27B | 27B만 Cloudflare 무료 |
| Qwen3.8-Flash-Next | 12-15 (OpenRouter) | 공개 (OpenRouter 설명) | — | 없음 |
| Qwen4 Max | 11-16 (OpenRouter) | API만 | — | 없음 |
| **Qwen4-35B-A3B** | 12-04 | Apache 2.0 (보도) | 35B MoE, 활성 3B | NVIDIA 체험 |
| MiniMax M4 | 12-03 API | "몇 주 안에" 공개 예정 | 2.74T MoE, 활성 66B | 없음 (M3.1 Flash는 NVIDIA 체험) |
| 그 밖 | 9~11월 | 여러 가지 | — | Step-5 preview만 NVIDIA 체험 |

'그 밖'에는 Xiaomi MiMo V2.6, Tencent Hy4·Hy4 Flash, StepFun Step-5(11-30), Baidu ERNIE 5.5 Flash preview가 있어요.

- 미국 NVIDIA의 **Nemotron 3 Ultra 550B-A55B**도 볼 만해요. 06-04에 OpenMDW 라이선스로 나왔어요.
  모델 카드의 지원 언어에 한국어가 있고, 한국어를 포함한 10개 언어 MMLU-ProX 평균이 83.0이에요.
  **Nemotron 3.5 Super VL 120B-A12B**도 있어요 (OpenRouter 10-15). 사용자가 10-31에 고른 Nemotron 3 120B와 같은 크기의 다음 판이에요.
- 보도로 본 순위:
  - 9월: 공개 모델 1위는 Kimi K3였어요 (Artificial Analysis 지표 59.7, 전체 1위와 6점 차이).
  - 12월: LLM Stats 표에서는 Kimi K3.1 Pro, DeepSeek V4.1 Flash, GLM-5.3 순이에요.

## 무료 길의 조건

**NVIDIA API 카탈로그 (build.nvidia.com) 무료 체험**
- 12-16 목록 API에 있는 모델: kimi-k3.1-pro, qwen4-35b-a3b, minimax-m3.1-flash, glm-5.3-flash, step-5-preview, nemotron-3-ultra, nemotron-3.5-super-vl 등이에요.
- 지금은 크레딧 대신 모델마다 속도 제한이 있어요. NVIDIA 포럼에서는 '분당 40번쯤'이라고 하지만 공식 숫자는 공개하지 않아요.
- 약관(NVIDIA API Trial Terms of Service): "limited trial purposes only and without use of the API Service or Generated Content in production".
  NVIDIA는 보낸 글(User Content)과 받은 답(Generated Content)을 제품 개선에 써요.
- → 시험 단어(일반 사전 낱말)로 가리고 견주기만 할 수 있어요. 앱 서버에는 쓰지 않아요.

**OpenRouter 무료판 (`:free`)**
- 12-16 목록에 있는 무료판은 17개예요. 이야기에 쓸 만한 것:
  - z-ai/glm-5.3:free — Decart가 FP4로 돌려요. 12-17 새벽 상태가 불안정했어요 (30분 가동 80%).
  - nvidia/nemotron-3-ultra-550b-a55b:free, nvidia/nemotron-3.5-super-vl:free — NVIDIA가 돌려서 위 체험 약관과 같아요.
  - google/gemma-4-31b-it:free
- DeepSeek·Kimi·Qwen 무료판은 없어요. Kimi K2.6은 6월에 무료판이 없어졌어요. qwen3.8-27b:free는 10월 목록에는 있었지만 12-16에는 없어요.
- 돈을 넣은 적 없는 계정은 하루 50번·분당 20번까지예요 (10달러 이상 넣으면 하루 1,000번인데, 돈이 드니 쓰지 않아요).
  `models` 대체 목록에 유료 모델을 넣으면 그 모델 값이 나가니 쓰지 않아요.
- 제공자마다 데이터 정책이 달라요. 무료 모델에도 '학습에 쓸 수 있는 제공자 허용' 설정이 따로 있어요.

두 곳 모두 Cloudflare Neuron을 쓰지 않아요. Cloudflare 하루 한도와는 따로예요.

## 한국어

- 새 모델들의 공개 점수는 코딩·에이전트·수학 위주예요. 한국어 이야기 글쓰기를 견준 자료는 찾지 못했어요.
- 11-26 판정에서 활성 4B인 MoE(Gemma 4 26B-A4B)는 4/10이고, 밀집 27B(Qwen 3.8)는 4/5였어요.
  Qwen4-35B-A3B는 활성 3B라서 점수가 높아도 이야기 글은 직접 읽어 봐야 알아요.
  보도에 따르면 Alibaba 표에서 Qwen 3.8 27B를 대부분 앞서요. 활성 3B라서 Cloudflare에 올라오면 Neuron 값이 훨씬 쌀 수 있어요.
  예전 qwen3-30b-a3b는 4,625 / 30,475로, 지금 기본의 10분의 1쯤이었어요.

## 제안 (사용자가 고를 것)

1. 앱(실제 서버)은 그대로 Cloudflare Qwen 3.8 27B를 써요. 12-17 33판 시험도 예정대로 해요.
2. 원하면 가리고 견주기를 해요. 같은 시험 단어 31개와 33판 요청 글로 이야기를 받아요.
   - 받을 모델: Kimi K3.1 Pro, Qwen4-35B-A3B, Nemotron 3 Ultra(또는 3.5 Super), GLM-5.3 가운데에서 골라요.
   - Qwen 3.8 이야기와 섞어서 판정 페이지에 올려요.
   - Neuron은 쓰지 않아요.
   - 필요한 것: 사용자가 NVIDIA(또는 OpenRouter) 무료 계정을 만들고, 키를 채팅이 아닌 안전한 입력 창으로 넣어 줘요.
3. 견주기에서 확실히 나은 모델이 나와도, 앱에 쓰려면 둘 중 하나가 필요해요.
   - 그 모델이 Cloudflare 무료에 올라와요.
   - 실제 서비스에 써도 되는 무료 길을 찾아요.
   그때 다시 사용자에게 물어요.

## 출처

- Cloudflare: [Workers AI 모델 목록](https://developers.cloudflare.com/workers-ai/models/), [가격(Neuron)](https://developers.cloudflare.com/workers-ai/platform/pricing/), [변경 기록 RSS](https://developers.cloudflare.com/changelog/rss/workers-ai.xml), [GLM-5.3 모델 페이지](https://developers.cloudflare.com/workers-ai/models/glm-5.3/)
- OpenRouter: [모델 목록 API](https://openrouter.ai/api/v1/models), [무료 한도](https://openrouter.ai/docs/api-reference/limits), [무료판 설명](https://openrouter.ai/docs/guides/routing/model-variants/free), [제공자 데이터 정책](https://openrouter.ai/docs/guides/privacy/provider-logging)
- NVIDIA: [모델 목록 API](https://integrate.api.nvidia.com/v1/models), [API Trial Terms of Service (PDF)](https://assets.ngc.nvidia.com/products/api-catalog/legal/NVIDIA%20API%20Trial%20Terms%20of%20Service.pdf), [Nemotron 3 Ultra 모델 카드](https://huggingface.co/nvidia/NVIDIA-Nemotron-3-Ultra-550B-A55B-BF16), [포럼: 크레딧 대신 속도 제한](https://forums.developer.nvidia.com/t/api-rate-limit-increase-is-not-granted-by-requesting-it-here/368420)
- 보도:
  - Qwen: [Qwen4-35B-A3B (MarkTechPost)](https://www.marktechpost.com/2026/12/04/alibaba-qwen4-35b-a3b-open-weight-moe-1m-context/), [Qwen4 35B가 Qwen3.8 27B를 앞섬](https://pristren.com/blog/qwen-open-weights-benchmarks-vllm/), [Qwen 3.8 27B Apache 2.0 (eWeek)](https://www.eweek.com/news/alibaba-qwen3-8-27b-license-apac-china/)
  - Kimi: [Kimi K3.1 Pro 가중치 (TechNode)](https://technode.com/2026/11/05/moonshot-ai-releases-kimi-k3-1-pro-model-weights/)
  - MiniMax: [MiniMax M4 (VentureBeat)](https://venturebeat.com/technology/minimax-m4-is-here-a-new-frontier-model-optimized-for-non-nvidia-chips-with-open-weights-to-come)
  - 12월 공개 모델 정리: [Qwen4·GLM-5.4·MiniMax M4](https://tech-insider.org/new-ai-models-december-qwen4-35b-a3b-glm-5-4-minimax-m4-weights/)
  - 순위: [Artificial Analysis 공개 모델 비교](https://artificialanalysis.ai/models/open-source), [LLM Stats 공개 모델 표](https://llm-stats.com/leaderboards/open-llm-leaderboard)
