import { loadEnvLocal } from './api-middleware.mjs';
import { parseOrigin } from '../api/_lib/http.js';
import { parseServiceAccount } from '../api/_lib/handler.js';

loadEnvLocal(process.cwd());
const configured = (name) => Boolean(process.env[name]?.trim());
const missing = (purpose, names) => {
  const absent = names.filter((name) => !configured(name));
  if (absent.length) console.log(`${purpose}에 필요한 설정 — ${absent.join(', ')}`);
};

const vertex = ['GOOGLE_VERTEX_PROJECT', 'GOOGLE_VERTEX_SA_KEY'];
const storage = ['SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY'];
const hasVertexSetting = vertex.some(configured);
const hasKey = configured('GEMINI_API_KEY');
let invalid = false;

console.log('검사, 결과와 기본 직업 탐색에는 키가 필요 없습니다.');
missing('커리어넷 실시간 검색', ['CAREERNET_API_KEY']);
if (hasVertexSetting) {
  missing('Vertex AI', vertex);
  if (configured(vertex[1]) && !parseServiceAccount(process.env.GOOGLE_VERTEX_SA_KEY)) {
    console.log('GOOGLE_VERTEX_SA_KEY 형식을 확인하세요. 서비스 계정 JSON 또는 그 base64가 필요합니다.');
    invalid = true;
  }
  if (!vertex.every(configured)) invalid = true;
} else {
  missing(hasKey ? '가창 진로송' : 'AI와 가창 진로송', vertex);
}
missing('저장, 갤러리, 진로송과 공유 한도', storage);
if (storage.some(configured) && !storage.every(configured)) invalid = true;
missing('배포 시 출처 제한과 QR 주소 지정', ['ALLOWED_ORIGIN']);
if (configured('ALLOWED_ORIGIN') && process.env.ALLOWED_ORIGIN.split(',').some(value => !parseOrigin(value))) {
  console.log('ALLOWED_ORIGIN에 경로 없이 출처만 쉼표로 구분해 입력하세요.');
  invalid = true;
}
if (invalid) process.exitCode = 1;
