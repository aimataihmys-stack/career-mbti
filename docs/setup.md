# 서버 설정과 배포

먼저 [키 없는 실행](../README.md)으로 검사와 직업 선택을 확인하세요. 실시간 검색, 저장, AI는 각각 추가할 수 있습니다. 운영 계정과 별개인 실습용 프로젝트로 시작하세요.

## 1. 로컬 설정 준비

```sh
cp .env.example .env.local
npm run doctor
```

이미 `.env.local`이 있으면 복사 단계를 건너뛰세요. [예시 파일](../.env.example)에서 필요한 항목만 채웁니다. 셸 설정이 파일보다 우선합니다. 변경한 뒤에는 개발 서버를 재시작하세요. 개인 키와 서비스 계정 파일을 저장소나 `public`에 넣지 마세요.

`GET /api/config`에서 기능별 활성화 표시와 모델 이름을 볼 수 있습니다. 서버가 설정을 인식하는지 보여 주며 실제 호출 성공 여부는 보장하지 않습니다.

## 2. 실시간 직업 조회 선택

[커리어넷에서 인증키를 신청](https://www.career.go.kr/cnet/front/openapi/openApiUseGuideCenter.do)하고 직업백과 조회 권한과 이용 조건을 확인한 뒤 `CAREERNET_API_KEY`를 지정합니다. 키가 없으면 저장소의 직업 자료를 읽습니다. [재배포 관련 확인 사항](../THIRD_PARTY.md)도 검토하세요.

## 3. 빈 Supabase에 저장 기능 추가

1. 새 프로젝트를 만들고 SQL Editor에서 아래 파일의 전체 내용을 번호순으로 각각 실행합니다. 기존 DB라면 적용 기록, 정책, 권한과 버킷 상태를 먼저 대조하세요.
   1. [스키마와 버킷, 한도 함수 생성](../supabase/migrations/20260827000001_reconstructed_schema.sql)
   2. [서버 역할의 테이블 권한](../supabase/migrations/20261121025954_grant_service_role_tables.sql)
   3. [한도 함수 권한과 비공개 버킷 검사](../supabase/migrations/20261227000001_server_access.sql)
2. 앱 테이블 5개에 [RLS](https://supabase.com/docs/guides/database/postgres/row-level-security)가 켜져 있는지 확인합니다. 브라우저용 정책을 추가하지 마세요. Storage의 `moodboards`, `songs`는 [비공개 버킷](https://supabase.com/docs/guides/storage/buckets/fundamentals)이어야 합니다. 기존 공개 버킷이 있으면 마지막 검사가 중단됩니다.
3. 빈 테스트 프로젝트에서 [서버 권한 시험](../supabase/tests/server.sql)을 한 번에 실행하세요. 카드·캐시 쓰기와 `consume_rate_bucket`의 허용, 거절, 초기화를 검사하고 끝에 롤백합니다. Storage의 실제 업로드·서명·다운로드는 별도 확인이 필요합니다.
4. 프로젝트 URL을 `SUPABASE_URL`에, [서버용 secret 또는 service_role 키](https://supabase.com/docs/guides/api/api-keys)를 `SUPABASE_SERVICE_ROLE_KEY`에 넣습니다. 이 키는 RLS를 우회할 수 있습니다. 브라우저와 공유하지 마세요.
5. 공개 범위를 정할 때까지 `GALLERY_ENABLED=false`를 권합니다. 기본값은 저장소가 설정되면 갤러리 활성화입니다. [갤러리와 QR의 공개 범위 차이](../SECURITY.md)를 확인하세요.

Supabase 없이 AI만 설정하면 포스터는 저장되지 않고 응답에 이미지로 돌아옵니다. 카드 ID가 필요한 재생성·진로송·QR은 저장 기능이 필요합니다.

## 4. AI와 비용 설정

[학생 개인정보와 연령 조건](../SECURITY.md)을 먼저 확인하세요. 허용 범위가 불분명하면 AI 설정을 비워 두세요.

1. [Vertex AI 시작 안내](https://cloud.google.com/vertex-ai/generative-ai/docs/start/quickstarts/quickstart-multimodal)에 따라 전용 프로젝트의 결제와 Vertex AI API를 설정합니다. 서비스 계정에는 모델 호출에 필요한 권한만 부여하세요.
2. `GOOGLE_VERTEX_PROJECT`에는 프로젝트 ID를, `GOOGLE_VERTEX_SA_KEY`에는 서비스 계정 JSON 한 줄 또는 그 전체를 base64로 인코딩한 한 줄을 넣습니다. 로컬 JSON은 작은따옴표로 감싸 키 안의 역슬래시를 보존하세요. base64는 암호화 기능이 없습니다.
3. `GOOGLE_VERTEX_LOCATION`의 기본값은 `global`입니다. [기본 모델](../api/_lib/model-policy.js)이 프로젝트와 리전에서 제공되는지 확인하고 필요하면 [예시의 모델별 변수](../.env.example)로 바꾸세요. 특히 가창 모델은 별도 접근 조건이 있을 수 있습니다. 프로젝트와 서비스 계정 중 하나라도 입력하면 Vertex 설정을 우선하며 오류 시 다른 API 키로 자동 전환하지 않습니다.
4. [모델 요금표](https://cloud.google.com/vertex-ai/generative-ai/pricing)에서 텍스트 입력·출력, 이미지 크기와 횟수, 오디오 생성 비용을 각각 계산하세요. 포스터 한 장에도 장면 기획과 이미지 생성이 들어갑니다. 재시도나 지연 시 중복 호출, 함수 실행 시간, DB·파일 저장과 전송 비용도 고려하세요.

### 하루 한도를 정하는 법

아래는 실습 인원 20명에게 이미지 요청 두 번씩과 노래 한 번씩을 예상한 예시입니다. 한도는 Supabase 프로젝트를 공유하는 전체 이용자에게 적용됩니다.

```dotenv
AI_DAILY_CAP_IMAGE=40
AI_DAILY_CAP_MUSIC=20
```

| 설정 | 기본 요청 수 | 집계 범위 |
| --- | ---: | --- |
| `AI_DAILY_CAP_IMAGE` | 1,200 | 포스터·재생성·포토카드 합계, 24시간 |
| `AI_DAILY_CAP_MUSIC` | 400 | 진로송 생성, 24시간 |
| `AI_MIN_CAP_MOODBOARD`, `AI_MIN_CAP_REGEN`, `AI_MIN_CAP_MUSIC` | 각각 90 | 각 기능별 IP당 1분 |
| `AI_MIN_CAP_PHOTOCARD` | 300 | IP당 **1시간** |

- 첫 요청부터 86,400초가 지난 뒤 다음 요청으로 하루 집계가 다시 시작됩니다. 양의 정수를 넣으세요. **0은 해당 한도를 해제합니다.** 빈 값이나 잘못된 값은 기본값을 씁니다.
- 생성 전에 요청을 세므로 나중에 실패해도 차감될 수 있고, 한 요청에서 모델 호출이 여러 번 발생할 수 있습니다. AI 질문·로드맵·가사 준비에는 위 일일 한도가 적용되지 않습니다.
- Supabase 미설정, RPC 오류 또는 1.5초 초과 시 해당 공유 제한을 건너뜁니다. 인스턴스별 메모리 제한은 유지되지만 재시작과 수평 확장에 영향을 받습니다. 학교에서 하나의 IP를 공유하면 여러 사용자가 함께 제한될 수 있습니다.
- 제공사 할당량과 외부 접근 제한을 함께 설정하세요. [Google Cloud 예산 알림](https://cloud.google.com/billing/docs/how-to/budgets)은 자체적으로 지출을 차단하지 않습니다. 과금 중단이 필요하면 생성 API 접근을 차단하고 서버의 AI 자격 증명을 해제한 뒤 재배포하세요.

## 5. Vercel에 배포

1. 공개 권리와 [개인정보 처리 절차](../SECURITY.md)를 검토한 자신의 저장소를 Vercel에서 가져옵니다. 프로젝트 루트는 `package.json`이 있는 폴더로 정합니다.
2. Vite, [Node.js 24.x](https://vercel.com/docs/functions/runtimes/node-js/node-js-versions), 설치 `npm ci`, 빌드 `npm run build`, 출력 `dist`를 지정하세요. [vercel.json](../vercel.json)의 함수별 최대 시간(최장 300초), 메모리와 [플랜 한도](https://vercel.com/docs/functions/limitations)를 비교합니다. 정적 파일만 올리면 `/api`가 동작하지 않습니다.
3. 도메인을 정하고 [프로젝트 환경 변수](https://vercel.com/docs/environment-variables)에 필요한 값만 추가합니다. Production과 Preview는 키·버킷·데이터를 분리하세요. 기본 보안 정책은 `*.supabase.co`를 허용합니다. 별도 저장소 도메인을 쓰려면 해당 도메인만 추가하세요.
4. `ALLOWED_ORIGIN`에는 경로 없는 실제 출처를 씁니다. 예를 들어 `https://career.example.org,https://school.example.org`에서 첫 주소가 QR 기준입니다. 와일드카드를 사용하지 마세요. 같은 출처에서 화면과 API를 함께 제공합니다.
5. 설정 변경 후 새로 배포합니다. 먼저 `/api/config`, 10문항과 직업 상세, `#gallery`, `/m.html` 진입을 확인하세요. 저장과 유료 기능은 권한·사용료·공개 범위를 확인한 테스트 환경에서 가상 자료로 별도 검증하세요.
