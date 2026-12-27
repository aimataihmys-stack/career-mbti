# 나만의 직업 MBTI

10문항에 답해 여섯 자리 진로 성향 코드를 얻고 관심 직업을 고르는 한국어 웹앱입니다. AI에게 질문하고 로드맵을 만들거나, 꿈보드에 진로송과 QR을 붙일 수 있습니다. 결과는 진로를 탐색하는 대화의 출발점으로 활용하세요.

## 키 없이 시작하기

Node.js 24와 npm을 권장합니다. 저장소를 복제한 뒤 프로젝트 폴더에서 실행하세요.

```sh
npm install
npm run dev
```

터미널에 표시된 주소를 엽니다. 환경 변수 파일 없이 검사 시작 → 10문항 → 여섯 자리 결과 → 추천 직업 상세 → 직업 선택까지 해 볼 수 있습니다. Vite가 로컬 `/api`도 함께 실행합니다. 기본 직업 설명은 저장소에서 읽습니다. 실시간 검색 범위와 일부 통계는 제한됩니다.

AI 생성 요청에 설정 안내가 나오면 `npm run doctor`로 필요한 변수 이름을 확인하세요. 키가 전혀 없어도 정상 종료합니다. 일부만 입력한 설정 쌍이나 잘못된 서비스 계정·출처 형식은 종료 코드 1로 알립니다. 자격 증명 값은 출력하지 않으며 실제 서비스 권한이나 잔액은 검사하지 않습니다.

## 기능을 추가할 때

| 사용할 기능 | 필요한 서버 설정 |
| --- | --- |
| 검사, 결과, 기본 직업 추천·검색·상세 | 없음 |
| 커리어넷 실시간 직업 조회 | `CAREERNET_API_KEY` |
| AI 질문, 로드맵, 꿈보드 생성 | `GOOGLE_VERTEX_PROJECT`, `GOOGLE_VERTEX_SA_KEY` |
| 포스터 저장, 갤러리, 공유 사용량 한도 | Supabase 마이그레이션 후 `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` |
| 저장한 포스터 재생성, 가창 진로송, QR | Vertex AI와 Supabase를 함께 설정하고 배포 주소를 `ALLOWED_ORIGIN`에 지정 |

**학생 사진을 받거나 AI를 켜기 전에** 운영자가 개인정보 처리 근거, 만 14세 미만의 법정대리인 동의 요건, AI 제공사의 이용 연령과 학교 이용 조건을 확인해야 합니다. [Gemini Developer API 약관](https://ai.google.dev/gemini-api/terms)은 18세 미만 대상이거나 이들이 이용할 가능성이 있는 서비스에서의 사용을 제한합니다. 학생용 배포에는 이 경로를 사용하지 마세요. Vertex AI도 적용 계약과 모델별 조건을 별도로 확인하세요.

- [설치와 운영 안내](docs/setup.md)에서 서비스별 키 발급, 빈 Supabase 설정, Vercel 배포, 비용과 하루 한도를 확인하세요.
- [환경 변수 예시](.env.example)에서 필요한 설정만 `.env.local`에 넣고 서버를 다시 시작하세요. 브라우저로 노출되는 `VITE_` 접두어를 비밀값에 붙이지 마세요.
- [사진·개인정보와 공유 범위](SECURITY.md)를 검토하세요. 갤러리 노출 기간이 지나도 저장 파일과 발급된 QR 링크가 남을 수 있습니다.

## 개발과 검사

```sh
npm ci
npm run doctor
npm run typecheck
npm test
npm run build
npx astryx doctor --built dist
npm run dev -- --host 127.0.0.1 --port 4343 --strictPort
```

[CI](.github/workflows/ci.yml)는 Node 22.18.0과 24.x에서 설치, 타입 검사, 단위 시험, 빌드와 Astryx 검사를 실행합니다. 시험은 [모듈 훅](https://nodejs.org/api/module.html#moduleregisterhooksoptions)과 [TypeScript 직접 실행](https://nodejs.org/api/typescript.html#type-stripping)을 사용하므로 22 계열은 22.18.0 이상이 필요합니다. 화면 전체 흐름은 [Playwright](https://playwright.dev)를 설치한 뒤 `node tests/ui-v3.test.mjs`로 확인합니다. 다른 위치에 설치했다면 `PLAYWRIGHT_PATH`에 경로를 넣으세요. 실제 클라우드 연동은 별도로 확인하세요.

React와 Astryx 화면은 [src](src), Vercel Functions는 [api](api), 기본 직업 자료는 [data](data)에 있습니다. [모델 이름](api/_lib/model-policy.js)과 [진로송 장르 6종](api/_lib/song-genres.js)은 서버에서 관리합니다.

## 이용 조건

코드는 [MIT](LICENSE), `public/img`의 자체 그림·영상과 첫 화면 음악은 [CC BY-NC 4.0](LICENSE-ASSETS)입니다. 상업용 배포 전에는 미디어 권리를 따로 확보하거나 교체하세요. 글꼴·라이브러리·커리어넷은 [외부 자료와 이용 조건](THIRD_PARTY.md)을 따릅니다. 커리어넷에서 모은 직업 자료는 재배포 조건을 확인하지 못해 이 저장소에 넣지 않았습니다. 없어도 자체 작성한 직업 설명 80개로 동작합니다.

## English

Career MBTI is a Korean career exploration app. With Node.js 24, run `npm install` and `npm run dev`. No keys are required for the ten questions, six-character result, or local career selection. Run `npm run doctor` for missing optional settings. Before enabling AI or student uploads, review [setup and costs](docs/setup.md), [privacy and age requirements](SECURITY.md), and [third-party rights](THIRD_PARTY.md). Code is MIT. Project artwork, video and landing music are CC BY-NC 4.0. CareerNet data is not included; 80 self-written job summaries are used instead.
