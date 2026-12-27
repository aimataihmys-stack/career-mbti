# 외부 자료와 이용 조건

프로젝트 코드에는 [MIT](LICENSE), 저장소의 자체 그림·영상·첫 화면 음악에는 [CC BY-NC 4.0](LICENSE-ASSETS)이 적용됩니다. 아래 자료의 출처와 조건은 따로 유지하세요.

## 커리어넷 직업정보

커리어넷 응답을 모은 파일(`data/careernet-snapshot.json`)은 재배포 허용 여부를 확인하지 못해 이 저장소에 넣지 않았습니다. 서버는 이 파일이 없으면 자체 작성한 [직업 설명 80개](data/careernet-placeholder.json)를 사용하고, 인증키를 넣으면 실시간으로 조회합니다. 직접 모아 배포하려면 아래를 확인하세요.

- [공공데이터포털의 한국직업능력연구원 직업정보](https://www.data.go.kr/data/15057133/openapi.do)는 공공누리 제1유형을 표시합니다. [공공누리 제1유형](https://www.kogl.or.kr/info/licenseType1.do)은 해당 권리가 적용되는 범위에서 출처 표시를 조건으로 변경과 상업적 이용을 허용합니다. [같은 항목의 메타데이터](https://www.data.go.kr/catalog/15057133/openapi.json)에는 제3자 저작권 표시도 있습니다.
- 포털의 XML 설명은 [2023년 API 개편 공지](https://www.career.go.kr/cnet/front/openapi/openApiNoticeViewCenter.do?BBS_SEQ=6401987) 전 자료입니다. 앱이 사용하는 [현행 직업백과](https://m.career.go.kr/cnet/front/openapi/jobCenter.do)의 `jobs.json`과 `job.json` 응답을 모아 가공한 파일 전체에 위 조건이 적용되는지, 개별 저작자 표시가 더 필요한지 확인되지 않았습니다.
- 공개 전 제공기관에 응답 저장·가공·원본 및 변경본 재배포 범위와 표시 문구를 확인하세요. 실시간 조회도 [인증키 신청과 이용 안내](https://www.career.go.kr/cnet/front/openapi/openApiUseGuideCenter.do)를 확인하세요.

출처 표기 예시(권리 확인 후 실제 사용분에 맞게 수정)

> 한국직업능력연구원, [커리어넷 직업백과](https://www.career.go.kr/), 2026년 자료. Career MBTI contributors가 항목을 선별하고 직업명과 설명을 편집했습니다.

## 글꼴과 외부 사진

- [Figtree](https://github.com/erikdkennedy/figtree)는 © 2022 The Figtree Project Authors, SIL Open Font License 1.1입니다. Astryx 테마에 포함된 라틴 글꼴과 함께 `dist/assets/figtree.LICENSE.txt`를 배포하세요. 글꼴 단독 판매는 허용되지 않으며 수정 시 원문에 명시된 예약 이름 조건을 따르세요.
- [Pretendard와 Pretendard GOV](https://github.com/orioncactus/pretendard), [Noto Sans KR](https://github.com/notofonts/noto-cjk/blob/main/Sans/LICENSE)은 SIL OFL 1.1입니다. 기기에 설치된 글꼴을 이름으로 참조합니다. 직접 포함하면 저작권과 라이선스 원문도 제공하세요. Apple SD Gothic Neo, 맑은 고딕 등 시스템 글꼴은 각 공급사 조건을 따르며 파일을 제공하지 않습니다.
- [성향 자료](src/data/mbti-data.ts)에 있는 images.unsplash.com 사진 주소에는 [Unsplash 이용 조건](https://unsplash.com/license)이 적용됩니다. 사진의 단순 재판매와 경쟁 서비스용 수집은 제한됩니다. 사용 시 인물과 상표 등의 권리를 별도로 살피세요.

## 소프트웨어

버전은 [잠금 파일](package-lock.json)에서 확인하세요. 브라우저 번들의 외부 패키지 고지는 빌드 시 `dist/assets/licenses.md`로 생성됩니다. 배포에 포함하고, 서버·개발 도구를 재배포할 때는 해당 패키지와 포함된 하위 구성요소의 LICENSE, NOTICE도 확인하세요.

| 라이선스 | 직접 사용하는 패키지의 출처 | 재배포 시 확인할 사항 |
| --- | --- | --- |
| MIT | [Astryx CLI·Core·Theme Neutral](https://github.com/meta/astryx), [React·React DOM](https://github.com/facebook/react), [Heroicons](https://github.com/tailwindlabs/heroicons), [StyleX](https://github.com/facebook/stylex), [Supabase JS](https://github.com/supabase/supabase-js), [qrcode](https://github.com/soldair/node-qrcode), [React 타입 정의](https://github.com/DefinitelyTyped/DefinitelyTyped), [Vite](https://github.com/vitejs/vite), [Vite React 플러그인](https://github.com/vitejs/vite-plugin-react) | 저작권과 허가 문구 보존 |
| Apache-2.0 | [Google Gen AI SDK](https://github.com/googleapis/js-genai), [sharp](https://github.com/lovell/sharp), [TypeScript](https://github.com/microsoft/TypeScript) | 라이선스 사본과 적용되는 고지 유지, 수정한 파일에 변경 표시 |
| ISC | [linkedom](https://github.com/WebReflection/linkedom) | 저작권과 허가 문구 보존 |

서버가 사용하는 sharp의 네이티브 바이너리에는 [libvips](https://github.com/libvips/libvips) 등 별도 조건의 구성요소가 들어갑니다. [sharp 배포 안내](https://sharp.pixelplumbing.com/install/#licences)를 참고하세요. 외부 API 이용에는 각 제공기관의 약관이 별도로 적용됩니다.
