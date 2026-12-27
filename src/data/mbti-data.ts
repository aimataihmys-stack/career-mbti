import type {
  AlphabetMeaning,
  CharacterFieldMeta,
  ChipAlias,
  FieldInfo,
  FieldKey,
  HobbyInfo,
  MbtiResult,
  QuizQuestion,
  ScoreKey,
  SongLyrics,
  TraitInfo,
  TraitKey,
} from '../types/career';

export const TRAIT_AXES: readonly (readonly [TraitKey, TraitKey, TraitKey])[] = [
  ['Z', 'C', 'B'],
  ['D', 'I', 'E'],
  ['L', 'H', 'T'],
  ['O', 'F', 'M'],
  ['W', 'S', 'A'],
  ['R', 'K', 'P'],
] as const;

export const TRAIT_KEYS: readonly TraitKey[] = [
  'Z', 'C', 'B',
  'D', 'I', 'E',
  'L', 'H', 'T',
  'O', 'F', 'M',
  'W', 'S', 'A',
  'R', 'K', 'P',
] as const;

export const FIELD_KEYS: readonly FieldKey[] = [
  'tech',
  'art',
  'idea',
  'nature',
  'heart',
  'explore',
  'action',
  'media',
] as const;

export const QUESTIONS: readonly QuizQuestion[] = [
  {
    id: 1,
    kind: 'trait',
    categoryLabel: '성향 · 에너지',
    qEmoji: '🎒',
    text: '새 학기 첫날, 낯선 반에 들어섰을 때 나는?',
    options: [
      {
        text: '먼저 말을 걸어 새 친구부터 사귄다.',
        highlight: '먼저 말을 걸어',
        type: 'Z',
        emoji: '😆',
      },
      {
        text: '내 자리에 앉아 반 분위기를 천천히 살핀다.',
        highlight: '천천히 살핀다.',
        type: 'C',
        emoji: '🧐',
      },
      {
        text: '옆자리 친구랑만 가볍게 인사하고 지낸다.',
        highlight: '옆자리 친구랑만',
        type: 'B',
        emoji: '🎧',
      },
    ],
  },
  {
    id: 2,
    kind: 'field',
    categoryLabel: '관심 분야',
    qEmoji: '🏫',
    text: '학교에 나만의 동아리를 직접 만든다면?',
    options: [
      {
        text: '코딩과 로봇으로 생활 도구를 만드는 발명부',
        highlight: '코딩과 로봇',
        type: 'tech',
        emoji: '🤖',
      },
      {
        text: '그림과 디자인으로 포스터·굿즈를 꾸미는 아트부',
        highlight: '그림과 디자인',
        type: 'art',
        emoji: '🎨',
      },
      {
        text: '동식물과 환경·우주를 탐구하는 자연과학부',
        highlight: '동식물과 환경·우주',
        type: 'nature',
        emoji: '🌱',
      },
    ],
  },
  {
    id: 3,
    kind: 'trait',
    categoryLabel: '성향 · 탐구 방식',
    qEmoji: '🏰',
    text: '복잡한 레고 성을 처음 조립할 때 나는?',
    options: [
      {
        text: '설명서를 1쪽부터 꼼꼼히 보며 정확히 맞춘다.',
        highlight: '설명서를 1쪽부터',
        type: 'D',
        emoji: '📖',
      },
      {
        text: '표지 사진만 보고 내 상상대로 새 모양을 만든다.',
        highlight: '내 상상대로',
        type: 'I',
        emoji: '✨',
      },
      {
        text: '일단 블록부터 끼워 보며 손으로 익힌다.',
        highlight: '손으로 익힌다.',
        type: 'E',
        emoji: '🛠️',
      },
    ],
  },
  {
    id: 4,
    kind: 'field',
    categoryLabel: '관심 분야',
    qEmoji: '📚',
    text: '도서관에서 가장 먼저 발길이 향하는 코너는?',
    options: [
      {
        text: '창업과 트렌드, 기발한 기획 이야기를 담은 코너',
        highlight: '창업과 트렌드',
        type: 'idea',
        emoji: '💡',
      },
      {
        text: '사람 마음과 고민을 다루는 심리·에세이 코너',
        highlight: '심리·에세이',
        type: 'heart',
        emoji: '🤝',
      },
      {
        text: '미스터리 사건과 과학·역사 진실을 파헤치는 추리 코너',
        highlight: '추리 코너',
        type: 'explore',
        emoji: '🔍',
      },
    ],
  },
  {
    id: 5,
    kind: 'trait',
    categoryLabel: '성향 · 판단 기준',
    qEmoji: '🍿',
    text: '추리 영화를 볼 때 내 머릿속은?',
    options: [
      {
        text: '앞선 대사와 단서를 따지며 범인의 트릭을 분석한다.',
        highlight: '트릭을 분석한다.',
        type: 'L',
        emoji: '🧐',
      },
      {
        text: '등장인물이 얼마나 힘들지 감정에 깊이 공감한다.',
        highlight: '감정에 깊이 공감한다.',
        type: 'H',
        emoji: '🥺',
      },
      {
        text: '분위기만 봐도 느낌이 와서 남들보다 먼저 범인을 직감한다.',
        highlight: '먼저 범인을 직감한다.',
        type: 'T',
        emoji: '⚡',
      },
    ],
  },
  {
    id: 6,
    kind: 'trait',
    categoryLabel: '성향 · 생활 리듬',
    qEmoji: '📅',
    text: '기말고사를 앞둔 나의 공부 스타일은?',
    options: [
      {
        text: '과목별 분량을 플래너에 적고 차근차근 끝낸다.',
        highlight: '플래너에 적고',
        type: 'O',
        emoji: '📅',
      },
      {
        text: '시험 전날 몰입해서 한 번에 집중해 끝낸다.',
        highlight: '한 번에 집중해',
        type: 'F',
        emoji: '🔥',
      },
      {
        text: '지루하면 과목을 바꿔 가며 여러 개를 함께 본다.',
        highlight: '여러 개를 함께',
        type: 'M',
        emoji: '🎧',
      },
    ],
  },
  {
    id: 7,
    kind: 'field',
    categoryLabel: '관심 분야',
    qEmoji: '🎮',
    text: '주말에 딱 하나에 푹 빠진다면 고를 활동은?',
    options: [
      {
        text: '회로와 시스템을 설계하는 코딩·건설 게임',
        highlight: '시스템을 설계',
        type: 'tech',
        emoji: '⚙️',
      },
      {
        text: '새 규칙과 이벤트를 짜는 보드·경영 기획 게임',
        highlight: '보드·경영 기획',
        type: 'idea',
        emoji: '🚀',
      },
      {
        text: '땀 흘리며 몸으로 승부하는 스포츠·액션 경기',
        highlight: '스포츠·액션 경기',
        type: 'action',
        emoji: '🏃',
      },
    ],
  },
  {
    id: 8,
    kind: 'trait',
    categoryLabel: '성향 · 협업 방식',
    qEmoji: '📝',
    text: '학교 조별 과제에서 내가 가장 편한 역할은?',
    options: [
      {
        text: '다 같이 모여 아이디어를 나누며 함께 완성한다.',
        highlight: '함께 완성한다.',
        type: 'W',
        emoji: '🤝',
      },
      {
        text: '내 파트를 나눠 혼자 방해 없이 깔끔하게 끝낸다.',
        highlight: '혼자 방해 없이',
        type: 'S',
        emoji: '👑',
      },
      {
        text: '팀 분위기를 챙기고 부족한 자료를 조용히 채운다.',
        highlight: '부족한 자료를',
        type: 'A',
        emoji: '🧩',
      },
    ],
  },
  {
    id: 9,
    kind: 'field',
    categoryLabel: '관심 분야',
    qEmoji: '🎉',
    text: '학교 축제나 친구 깜짝 파티에서 맡고 싶은 역할은?',
    options: [
      {
        text: '조명과 소품으로 사진이 잘 나오는 공간을 꾸민다.',
        highlight: '공간을 꾸민다.',
        type: 'art',
        emoji: '🖌️',
      },
      {
        text: '친구가 감동할 따뜻한 편지와 배려 이벤트를 챙긴다.',
        highlight: '따뜻한 편지와 배려',
        type: 'heart',
        emoji: '💌',
      },
      {
        text: '카메라와 마이크를 잡고 진행하며 분위기를 띄운다.',
        highlight: '진행하며 분위기를',
        type: 'media',
        emoji: '🎤',
      },
    ],
  },
  {
    id: 10,
    kind: 'trait',
    categoryLabel: '성향 · 선택 태도',
    qEmoji: '🍔',
    text: '처음 가 보는 식당에서 메뉴를 고를 때 나는?',
    options: [
      {
        text: '한 번도 안 먹어 본 시그니처 신메뉴에 도전한다.',
        highlight: '신메뉴에 도전한다.',
        type: 'R',
        emoji: '🔥',
      },
      {
        text: '실패 확률이 적은 익숙한 베스트 메뉴를 고른다.',
        highlight: '익숙한 베스트 메뉴',
        type: 'K',
        emoji: '🍚',
      },
      {
        text: '리뷰와 평점을 꼼꼼히 비교해 최선의 메뉴를 고른다.',
        highlight: '리뷰와 평점을 꼼꼼히',
        type: 'P',
        emoji: '⭐',
      },
    ],
  },
];

export const FIELD_APPEARANCE_COUNT: Record<FieldKey, number> = (() => {
  const counts: Record<FieldKey, number> = {
    tech: 0,
    art: 0,
    idea: 0,
    nature: 0,
    heart: 0,
    explore: 0,
    action: 0,
    media: 0,
  };
  for (const question of QUESTIONS) {
    for (const option of question.options) {
      if (Object.prototype.hasOwnProperty.call(counts, option.type)) {
        counts[option.type as FieldKey] += 1;
      }
    }
  }
  return counts;
})();

export const TRAIT_INFO: Record<TraitKey, TraitInfo> = {
  Z: {
    title: '에너지 뿜뿜 인싸',
    desc: '사람들과 어울릴 때 에너지가 솟고 리더십이 탁월해요.',
    tip: "의욕이 너무 넘쳐서 친구들 의견을 놓칠 때가 있어! '경청'만 장착하면 넌 완벽한 리더야.",
  },
  C: {
    title: '차분한 딥 다이버',
    desc: '혼자만의 시간에서 충전하며 깊은 사고력을 자랑해요.',
    tip: '완벽해질 때까지 숨겨두지 마! 70%만 완성해도 피드백을 받는 용기가 너를 폭발적으로 성장시킬 거야.',
  },
  B: {
    title: '유연한 마이페이스',
    desc: '상황에 맞춰 인싸와 아싸를 자유자재로 오가는 하이브리드예요.',
    tip: '이도 저도 아닌 박쥐처럼 보일 수 있어! 네가 진짜 원하는 게 뭔지 확실한 주관을 하나쯤은 세워둬.',
  },
  D: {
    title: '꼼꼼한 디테일 장인',
    desc: '작은 부분도 놓치지 않고 꼼꼼하게 완벽한 결과를 만들어 내요.',
    tip: "시작부터 너무 완벽하게 하려다 번아웃 온다! '대충이라도 일단 시작하기' 마인드가 시급해.",
  },
  I: {
    title: '통통 튀는 아이디어 뱅크',
    desc: '남들이 생각하지 못한 기발하고 재미있는 상상력이 풍부해요.',
    tip: "아이디어는 천재적인데 마무리가 아쉬워! 재미없고 귀찮더라도 '딱 하나만 끝까지 완성해보기'를 연습해봐.",
  },
  E: {
    title: '거침없는 행동대장',
    desc: '머리 아픈 이론보다는 직접 몸으로 부딪히며 배우는 걸 좋아해요.',
    tip: "일단 저지르고 수습하느라 고생이지? 딱 5분만 멈춰서 '다음에 벌어질 일'을 시뮬레이션해봐.",
  },
  L: {
    title: '냉철한 팩트 체크',
    desc: '문제가 생겼을 때 당황하지 않고 원인을 정확하게 분석해내요.',
    tip: "팩트도 중요하지만 가끔은 '공감'이 정답일 때가 있어. 친구가 힘들 땐 따지기보다 일단 고개를 끄덕여줘.",
  },
  H: {
    title: '따뜻한 공감 요정',
    desc: '다른 사람의 마음을 잘 이해하고 배려해서 최고의 팀워크를 만들어요.',
    tip: "남 챙기느라 정작 네 멘탈이 갈리고 있잖아! 착한 아이 콤플렉스는 버리고 '당당하게 거절하는 법'을 배워.",
  },
  T: {
    title: '센스 만점 직관러',
    desc: '분위기나 상황의 숨은 의미를 남들보다 빠르게 캐치하는 놀라운 직감과 센스가 있어요.',
    tip: "너의 직감은 아주 훌륭하지만, 친구들을 설득할 때는 이유가 필요해. 생각을 '말과 글'로 차근차근 정리하는 연습을 해봐.",
  },
  O: {
    title: '완벽한 플랜 설계자',
    desc: '목표를 세우고 일정을 철저히 관리해서 안정적으로 일을 마쳐요.',
    tip: '계획 틀어지면 엄청 스트레스받지? 세상엔 변수가 원래 많아. 플랜 B, 플랜 C를 유연하게 즐기는 법을 배워.',
  },
  F: {
    title: '자유로운 프리스타일',
    desc: '위기나 갑작스러운 상황에서도 순발력 있게 휙휙 잘 대처해요.',
    tip: "벼락치기가 매번 통할 거란 착각은 버려! 마감일 하루 전날에는 무조건 끝내는 '마지노선 습관'을 꼭 들여.",
  },
  M: {
    title: '동시다발 멀티태스커',
    desc: '한 가지만 하면 지루해! 여러 가지 일을 동시에 처리하는 능력자예요.',
    tip: '이것저것 다 건드리다 하나도 제대로 안 끝날 수 있어. 멀티가 안 먹히는 중요한 일엔 스마트폰 끄고 원툴로 가!',
  },
  W: {
    title: '함께하는 시너지',
    desc: '친구들과 잘 소통하고 협력해서 혼자일 때보다 더 좋은 결과를 내요.',
    tip: '혼자 남겨졌을 때 너무 불안해하지 마! 남의 허락이나 확인 없이도 네 결정을 믿고 밀어붙이는 뚝심을 길러.',
  },
  S: {
    title: '몰입하는 마이웨이',
    desc: '누구의 방해 없이 나만의 공간에서 집중할 때 최고의 실력을 발휘해요.',
    tip: "모든 걸 혼자 다 하려다 지칠 수 있어. 가끔은 남을 믿고 역할을 나누는 '위임'도 엄청난 능력이야.",
  },
  A: {
    title: '든든한 서포터',
    desc: '전면에 나서기보다 뒤에서 묵묵히 팀의 빈틈을 채우고 조율해줘요.',
    tip: "항상 남을 빛내주느라 네 공로가 가려져! 네가 잘한 건 당당하게 '내가 했다'고 어필할 줄도 알아야 해.",
  },
  R: {
    title: '한계 없는 모험가',
    desc: '새로운 변화를 두려워하지 않고 과감하게 도전하는 용기가 있어요.',
    tip: "무조건 직진하다가 크게 다칠 수 있어! 가끔은 멈춰서 주변을 돌아보고 '안전망'을 세워두는 신중함을 챙겨.",
  },
  K: {
    title: '흔들림 없는 수호자',
    desc: '돌다리도 두드려보는 신중함으로 실수 없이 안전하게 목표를 달성해요.',
    tip: '새로운 시도를 너무 두려워하지 마! 가끔은 실패할 각오를 하고 과감하게 저질러 보는 것도 큰 경험이 돼.',
  },
  P: {
    title: '끝없는 완벽주의',
    desc: '현재에 안주하지 않고 끊임없이 분석하여 더 나은 성장을 추구해요.',
    tip: '100점을 못 맞을 바엔 포기하겠다는 마인드가 제일 위험해! 80점짜리라도 일단 완성해서 내놓는 게 승자야.',
  },
};

export const FIELD_DATA: Record<FieldKey, FieldInfo> = {
  tech: {
    emoji: '💻',
    title: '스마트한 디지털 설계자',
    desc: '코딩, 프로그램, 데이터를 다루며 세상의 편리를 만드는 첨단 기술 분야예요.',
    clubs: ['코딩 및 알고리즘 동아리', '로봇/드론 발명반', 'IT 기기 탐구반'],
    keywords: ['#문제해결력', '#논리적사고', '#IT시스템이해', '#데이터분석'],
    imageUrl: 'https://images.unsplash.com/photo-1518770660439-4636190af475?auto=format&fit=crop&w=1200&q=80',
  },
  art: {
    emoji: '🎨',
    title: '감각적인 비주얼 크리에이터',
    desc: '머릿속 상상을 아름답고 트렌디하게 현실로 만들어내는 디자인과 예술 영역이에요.',
    clubs: ['미술/일러스트 부', '영상 제작 및 편집부', '공간 디자인/건축반'],
    keywords: ['#창의적표현', '#시각적소통능력', '#트렌드분석', '#탁월한미적감각'],
    imageUrl: 'https://images.unsplash.com/photo-1513364776144-60967b0f800f?auto=format&fit=crop&w=1200&q=80',
  },
  idea: {
    emoji: '💡',
    title: '판을 짜는 아이디어 기획자',
    desc: '새로운 프로젝트를 계획하고 사람들의 마음을 움직이는 기획과 비즈니스 분야예요.',
    clubs: ['창업/비즈니스 동아리', '학생회 축제 기획부', '경제/마케팅 탐구반'],
    keywords: ['#프로젝트기획력', '#리더십과추진력', '#전략적사고', '#독창적아이디어'],
    imageUrl: 'https://images.unsplash.com/photo-1493612276216-ee3925520721?auto=format&fit=crop&w=1200&q=80',
  },
  nature: {
    emoji: '🌱',
    title: '호기심 많은 지구별 탐험가',
    desc: '생명과 환경, 광활한 우주와 자연의 신비로운 원리를 끈기 있게 연구하는 과학의 세계예요.',
    clubs: ['생태/환경 지킴이부', '천체 우주 관측 동아리', '생명과학 실험반'],
    keywords: ['#끈기있는탐구정신', '#자연친화적가치관', '#지속가능성연구', '#과학적호기심'],
    imageUrl: 'https://images.unsplash.com/photo-1441974231531-c6227db76b6e?auto=format&fit=crop&w=1200&q=80',
  },
  heart: {
    emoji: '🤝',
    title: '마음을 안아주는 멘탈 힐러',
    desc: '사람들의 아픈 마음을 치유하고 선한 영향력을 전파하는 교육과 심리 상담 분야예요.',
    clubs: ['또래 심리 상담부', '사회 문제 탐구 동아리', '교육/봉사 나눔 동아리'],
    keywords: ['#뛰어난공감능력', '#갈등중재와조율', '#경청과소통', '#따뜻한이타적리더십'],
    imageUrl: 'https://images.unsplash.com/photo-1529156069898-49953e39b3ac?auto=format&fit=crop&w=1200&q=80',
  },
  explore: {
    emoji: '🕵️',
    title: '진실을 찾는 명탐정',
    desc: '하나에 꽂히면 끝장을 보는, 숨겨진 진실과 복잡한 정보를 찾아내는 탐구 영역이에요.',
    clubs: ['역사/사회 심층 탐구반', '시사 토론 및 신문부', '과학 수사/추리 동아리'],
    keywords: ['#집요한정보수집력', '#비판적사고능력', '#현상분석및추리', '#끝없는지적호기심'],
    imageUrl: 'https://images.unsplash.com/photo-1501281668745-f7f57925c3b4?auto=format&fit=crop&w=1200&q=80',
  },
  action: {
    emoji: '🏃',
    title: '지치지 않는 액션 마스터',
    desc: '가장 앞장서서 땀 흘리며 극한의 에너지를 뿜어내는 역동적인 스포츠 및 현장 분야예요.',
    clubs: ['스포츠/구기종목 부', '경찰/소방 진로 탐색반', '체육 대회 기획 동아리'],
    keywords: ['#빠른실행력', '#팀워크와협동심', '#위기대처순발력', '#강인한체력과정신력'],
    imageUrl: 'https://images.unsplash.com/photo-1552674605-db6ffd4facb5?auto=format&fit=crop&w=1200&q=80',
  },
  media: {
    emoji: '🎤',
    title: '스포트라이트 주인공',
    desc: '수많은 사람들의 시선을 사로잡고 나만의 매력을 과감히 뽐내는 미디어 예술 분야예요.',
    clubs: ['교내 방송부/아나운서반', '연극/뮤지컬 연기 동아리', '유튜브/크리에이터반'],
    keywords: ['#탁월한자기표현력', '#대중소통능력', '#콘텐츠제작역량', '#시선을즐기는자신감'],
    imageUrl: 'https://images.unsplash.com/photo-1516280440502-a169b1686737?auto=format&fit=crop&w=1200&q=80',
  },
};

export const ALPHABET_MEANING: Record<TraitKey, AlphabetMeaning> = {
  Z: { name: '외향', full: '외향 에너지', tip: '사람들과 어울리며 텐션 UP' },
  C: { name: '내향', full: '내향 집중력', tip: '혼자만의 딥한 시간 선호' },
  B: { name: '조율', full: '마이페이스', tip: '상황에 맞춰 텐션 조절' },
  D: { name: '디테일', full: '디테일 마스터', tip: '정확한 팩트와 꼼꼼함' },
  I: { name: '상상', full: '통통 튀는 상상', tip: '미래 가능성과 아이디어' },
  E: { name: '경험', full: '직진 행동파', tip: '백문이 불여일견, 일단 부딪힘' },
  L: { name: '논리', full: '냉철한 논리', tip: '원인을 분석하고 팩트 체크' },
  H: { name: '공감', full: '따뜻한 공감', tip: '타인의 감정과 마음 배려' },
  T: { name: '직관', full: '뛰어난 직관력', tip: '빠른 눈치와 남다른 센스' },
  O: { name: '계획', full: '철저한 계획', tip: '미리 준비하고 체계적 실행' },
  F: { name: '자유', full: '유연한 자유', tip: '상황에 맞춰 즉흥적 대처' },
  M: { name: '멀티', full: '멀티태스킹', tip: '동시다발적으로 일 처리' },
  W: { name: '협력', full: '함께하는 시너지', tip: '팀워크와 적극적인 소통' },
  S: { name: '독립', full: '솔로 플레이', tip: '자율성과 개인적인 몰입' },
  A: { name: '서포트', full: '숨은 조력자', tip: '뒤에서 묵묵히 팀을 조율' },
  R: { name: '도전', full: '모험과 도전', tip: '새로운 변화와 스릴 즐김' },
  K: { name: '안정', full: '신중한 안정감', tip: '검증된 방법과 안전 추구' },
  P: { name: '완벽', full: '집요한 분석', tip: '계속해서 효율과 정답 탐구' },
};

export const HOBBY_DATA: Record<TraitKey, HobbyInfo> = {
  Z: { hobby: '친구들과 인생네컷 찍으러 가기', item: '반짝이는 폰케이스' },
  C: { hobby: '방구석 영화관 오픈 (팝콘 필수!)', item: '노이즈 캔슬링 이어폰' },
  B: { hobby: '삘 꽂히는 예쁜 감성 카페 찾아가기', item: '좋아하는 플레이리스트' },
  D: { hobby: '스티커로 다이어리 꽉꽉 채워 꾸미기', item: '3색 볼펜과 형광펜' },
  I: { hobby: '태블릿으로 아무거나 끄적이며 상상하기', item: '백지 무지 노트' },
  E: { hobby: '코인노래방 가서 신곡 완벽 마스터하기', item: '편안한 핏의 후드티' },
  L: { hobby: '추리 소설 읽거나 방탈출 게임 하러가기', item: '스마트 워치' },
  H: { hobby: '단짝 친구와 비밀 교환일기 쓰기', item: '달달하고 따뜻한 핫초코' },
  T: { hobby: '타로카드나 별자리 운세 재미로 보기', item: '행운의 네잎클로버 키링' },
  O: { hobby: '방 구조 바꾸거나 내 책상 깔끔하게 정리하기', item: '예쁜 탁상 달력' },
  F: { hobby: '목적지 없이 버스 타고 끝 종점 가보기', item: '폴라로이드 카메라' },
  M: { hobby: '노래 들으며 웹툰 보며 간식 먹기', item: '거치대 달린 폰 그립톡' },
  W: { hobby: '친구들과 협동 보드게임이나 멀티 게임하기', item: '우정 팔찌' },
  S: { hobby: '나만의 조용한 비밀 아지트(장소) 발굴하기', item: '챙이 넓은 볼캡 모자' },
  A: { hobby: '친한 친구 고민 상담해주며 힐링 타임 갖기', item: '푹신하고 부드러운 쿠션' },
  R: { hobby: '클라이밍이나 안 해본 새로운 운동 도전하기', item: '발이 편안한 운동화' },
  K: { hobby: '늘 먹던 최애 간식 먹으며 하루 종일 뒹굴기', item: '포근하고 부드러운 수면 담요' },
  P: { hobby: '관심 있는 주제 유튜브 끝까지 파헤쳐보기', item: '눈이 편안한 블루라이트 안경' },
};

export const JOB_LIST: Record<FieldKey, readonly [string, string, string, string]> = {
  tech: ['소프트웨어/앱 개발자', '인공지능(AI) 전문가', '정보 보안 전문가(화이트해커)', '데이터 과학자/분석가'],
  art: ['웹툰/일러스트 작가', 'UI/UX 서비스 디자이너', '3D 컴퓨터 그래픽/모션 디자이너', '건축/공간 설계사'],
  idea: ['스타트업 창업가(CEO)', '마케팅/브랜딩 디렉터', 'IT 서비스 기획자', '경영 전략 컨설턴트'],
  nature: ['생태/환경 과학 연구원', '스마트 농업/바이오 전문가', '우주 항공 공학자', '신약 개발 연구원'],
  heart: ['임상 심리 상담 전문가', '교육 콘텐츠 기획자/교사', '사회복지사', '인사(HR) 매니저'],
  explore: ['범죄 프로파일러', '금융/투자 펀드매니저', '빅데이터 트렌드 분석가', '디지털 포렌식 수사관'],
  action: ['프로 스포츠 선수', '경찰관 및 특수 요원', '현장 총괄 프로듀서/감독', '글로벌 물류 인프라 관리자'],
  media: ['유튜브/틱톡 크리에이터', '아이돌 및 무대 연출가', '방송 PD 및 예능 작가', '전문 쇼호스트'],
};

export const CHARACTER_FIELDS: Record<FieldKey, CharacterFieldMeta> = {
  tech: {
    field: 'tech',
    src: '/img/characters/tech.webp',
    emoji: '💻',
    label: '디지털 설계자',
    alt: '노트북을 든 스마트한 디지털 설계자 3D 클레이 캐릭터',
  },
  art: {
    field: 'art',
    src: '/img/characters/art.webp',
    emoji: '🎨',
    label: '비주얼 크리에이터',
    alt: '팔레트와 붓을 든 감각적인 비주얼 크리에이터 3D 클레이 캐릭터',
  },
  idea: {
    field: 'idea',
    src: '/img/characters/idea.webp',
    emoji: '💡',
    label: '아이디어 기획자',
    alt: '반짝이는 전구를 든 판을 짜는 아이디어 기획자 3D 클레이 캐릭터',
  },
  nature: {
    field: 'nature',
    src: '/img/characters/nature.webp',
    emoji: '🌱',
    label: '지구별 탐험가',
    alt: '새싹 화분을 든 호기심 많은 지구별 탐험가 3D 클레이 캐릭터',
  },
  heart: {
    field: 'heart',
    src: '/img/characters/heart.webp',
    emoji: '🤝',
    label: '멘탈 힐러',
    alt: '따뜻한 하트를 안은 마음을 안아주는 멘탈 힐러 3D 클레이 캐릭터',
  },
  explore: {
    field: 'explore',
    src: '/img/characters/explore.webp',
    emoji: '🕵️',
    label: '명탐정',
    alt: '돋보기를 든 진실을 찾는 명탐정 3D 클레이 캐릭터',
  },
  action: {
    field: 'action',
    src: '/img/characters/action.webp',
    emoji: '🏃',
    label: '액션 마스터',
    alt: '운동화를 신고 힘차게 뛰는 지치지 않는 액션 마스터 3D 클레이 캐릭터',
  },
  media: {
    field: 'media',
    src: '/img/characters/media.webp',
    emoji: '🎤',
    label: '스포트라이트 주인공',
    alt: '마이크를 든 스포트라이트 주인공 3D 클레이 캐릭터',
  },
};

export const DEFAULT_CHARACTER_FIELD: FieldKey = 'idea';

export function resolveResultCharacter(primaryField?: string | null): CharacterFieldMeta {
  const key = String(primaryField || '').trim().toLowerCase() as FieldKey;
  return Object.prototype.hasOwnProperty.call(CHARACTER_FIELDS, key)
    ? CHARACTER_FIELDS[key]
    : CHARACTER_FIELDS[DEFAULT_CHARACTER_FIELD];
}

export const CHIP_ALIASES: Record<string, ChipAlias> = {
  '소프트웨어/앱 개발자': { name: '소프트웨어개발자', search: '소프트웨어개발자', field: 'tech' },
  '인공지능(AI) 전문가': { name: '인공지능엔지니어', search: '인공지능', field: 'tech' },
  '정보 보안 전문가(화이트해커)': { name: '정보보호전문가', search: '정보보호', field: 'tech' },
  '데이터 과학자/분석가': { name: '데이터마이너', search: '데이터마이너', field: 'tech' },
  '웹툰/일러스트 작가': { name: '웹툰작가', search: '웹툰작가', field: 'art' },
  'UI/UX 서비스 디자이너': { name: 'UX디자인컨설턴트', search: 'UX디자인', field: 'art' },
  '3D 컴퓨터 그래픽/모션 디자이너': { name: '3D컴퓨터그래픽디자이너', search: '3D컴퓨터그래픽', field: 'art' },
  '건축/공간 설계사': { name: '건축가', search: '건축가', field: 'art' },
  '스타트업 창업가(CEO)': { name: '스타트업창업가', search: '창업가', field: 'idea' },
  '마케팅/브랜딩 디렉터': { name: '마케팅전문가', search: '마케팅전문가', field: 'idea' },
  'IT 서비스 기획자': { name: '서비스기획자', search: '서비스기획자', field: 'idea' },
  '경영 전략 컨설턴트': { name: '경영컨설턴트', search: '경영컨설턴트', field: 'idea' },
  '생태/환경 과학 연구원': { name: '환경공학기술자', search: '환경공학기술자', field: 'nature' },
  '스마트 농업/바이오 전문가': { name: '스마트팜운영자', search: '스마트팜', field: 'nature' },
  '우주 항공 공학자': { name: '항공우주공학기술자', search: '항공우주공학', field: 'nature' },
  '신약 개발 연구원': { name: '신약개발연구원', search: '신약개발', field: 'nature' },
  '임상 심리 상담 전문가': { name: '상담전문가', search: '상담전문가', field: 'heart' },
  '교육 콘텐츠 기획자/교사': { name: '중등학교교사', search: '중등학교교사', field: 'heart' },
  '사회복지사': { name: '사회복지사', search: '사회복지사', field: 'heart' },
  '인사(HR) 매니저': { name: '인사담당자', search: '인사담당자', field: 'heart' },
  '범죄 프로파일러': { name: '범죄심리분석관', search: '범죄심리분석관', field: 'explore' },
  '금융/투자 펀드매니저': { name: '펀드매니저', search: '펀드매니저', field: 'explore' },
  '빅데이터 트렌드 분석가': { name: '빅데이터전문가', search: '빅데이터전문가', field: 'explore' },
  '디지털 포렌식 수사관': { name: '디지털포렌식수사관', search: '디지털포렌식', field: 'explore' },
  '프로 스포츠 선수': { name: '운동선수', search: '운동선수', field: 'action' },
  '경찰관 및 특수 요원': { name: '경찰관', search: '경찰관', field: 'action' },
  '현장 총괄 프로듀서/감독': { name: '방송연출가', search: '방송연출가', field: 'action' },
  '글로벌 물류 인프라 관리자': { name: '물류관리사', search: '물류관리사', field: 'action' },
  '유튜브/틱톡 크리에이터': { name: '개인미디어콘텐츠제작자', search: '개인미디어콘텐츠제작자', field: 'media' },
  '아이돌 및 무대 연출가': { name: '가수', search: '가수', field: 'media' },
  '방송 PD 및 예능 작가': { name: '방송연출가', search: '방송연출가', field: 'media' },
  '전문 쇼호스트': { name: '쇼핑호스트', search: '쇼핑호스트', field: 'media' },
};

export function normName(value: string): string {
  return String(value || '').toLowerCase().replace(/[\s()（）·ㆍ/.,-]/g, '');
}

export function resolveChipAlias(label: string): { label: string; name: string; search: string; field: FieldKey | '' } {
  const key = String(label || '').trim();
  if (Object.prototype.hasOwnProperty.call(CHIP_ALIASES, key)) {
    return { label: key, ...CHIP_ALIASES[key] };
  }
  const first = key.split(/[/(]/)[0].replace(/\s+/g, '');
  return { label: key, name: first, search: first || key.replace(/\s+/g, ''), field: '' };
}

export function namesMatch(a: string, b: string): boolean {
  const x = normName(a);
  const y = normName(b);
  if (!x || !y) return false;
  if (x === y) return true;
  const shorter = x.length <= y.length ? x : y;
  const longer = shorter === x ? y : x;
  return shorter.length >= 3 && longer.includes(shorter);
}

/**
 * Korean object particle selector: returns '을' when the final Hangul syllable has a jongseong (batchim)
 * or when the word ends in a non-Hangul character; returns '를' when the final syllable has no batchim.
 */
export function objectJosa(word: string): '을' | '를' {
  const s = String(word == null ? '' : word);
  if (!s.length) return '을';
  const c = s.charCodeAt(s.length - 1);
  if (!(c >= 0xac00 && c <= 0xd7a3)) return '을';
  return (c - 0xac00) % 28 === 0 ? '를' : '을';
}

function createEmptyScores(): Record<ScoreKey, number> {
  return {
    Z: 0, C: 0, B: 0,
    D: 0, I: 0, E: 0,
    L: 0, H: 0, T: 0,
    O: 0, F: 0, M: 0,
    W: 0, S: 0, A: 0,
    R: 0, K: 0, P: 0,
    tech: 0, art: 0, idea: 0, nature: 0, heart: 0, explore: 0, action: 0, media: 0,
  };
}

function mixUint32(value: number): number {
  let h = value >>> 0;
  h ^= h >>> 16;
  h = Math.imul(h, 0x7feb352d);
  h ^= h >>> 15;
  h = Math.imul(h, 0x846ca68b);
  h ^= h >>> 16;
  return h >>> 0;
}

function computeProfileSeed(scores: Record<ScoreKey, number>): number {
  let h = 2166136261;
  for (const key of TRAIT_KEYS) {
    h ^= scores[key] & 0xff;
    h = Math.imul(h, 16777619);
  }
  for (const key of FIELD_KEYS) {
    h ^= scores[key] & 0xff;
    h = Math.imul(h, 16777619);
  }
  return mixUint32(h);
}

function deterministicTieRank(seed: number, salt: string): number {
  let h = seed ^ 0x9e3779b9;
  for (let i = 0; i < salt.length; i += 1) {
    h ^= salt.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return mixUint32(h);
}

export function getSongGenreLabel(lyrics?: SongLyrics | null): string | null {
  const label = lyrics?.genre?.label;
  if (typeof label !== 'string') return null;
  const trimmed = label.trim();
  return trimmed ? trimmed : null;
}

export function calculateMbtiResult(answers: readonly (ScoreKey | undefined | null)[]): MbtiResult {
  const scores = createEmptyScores();
  let totalValidAnswers = 0;

  for (const ans of answers) {
    if (ans && Object.prototype.hasOwnProperty.call(scores, ans)) {
      scores[ans] += 1;
      totalValidAnswers += 1;
    }
  }

  const getHighestTrait = (traits: readonly [TraitKey, TraitKey, TraitKey]): TraitKey => {
    let maxVal = -1;
    let top = traits[0];
    for (const t of traits) {
      if (scores[t] > maxVal) {
        maxVal = scores[t];
        top = t;
      }
    }
    return top;
  };

  const type1 = getHighestTrait(TRAIT_AXES[0]);
  const type2 = getHighestTrait(TRAIT_AXES[1]);
  const type3 = getHighestTrait(TRAIT_AXES[2]);
  const type4 = getHighestTrait(TRAIT_AXES[3]);
  const type5 = getHighestTrait(TRAIT_AXES[4]);
  const type6 = getHighestTrait(TRAIT_AXES[5]);

  const letters: [TraitKey, TraitKey, TraitKey, TraitKey, TraitKey, TraitKey] = [
    type1,
    type2,
    type3,
    type4,
    type5,
    type6,
  ];
  const finalCode = letters.join('');

  const profileSeed = computeProfileSeed(scores);

  const sortedTraits = [...letters].sort((x, y) => {
    const scoreDiff = scores[y] - scores[x];
    if (scoreDiff !== 0) return scoreDiff;
    if (totalValidAnswers === 0) return 0;
    return (
      deterministicTieRank(profileSeed, `trait:${y}`) -
      deterministicTieRank(profileSeed, `trait:${x}`)
    );
  });
  const primaryTrait = sortedTraits[0];
  const secondaryTrait = sortedTraits[1];
  const tertiaryTrait = sortedTraits[2];

  const sortedFields = [...FIELD_KEYS].sort((x, y) => {
    const scoreDiff = scores[y] - scores[x];
    if (scoreDiff !== 0) return scoreDiff;
    if (totalValidAnswers === 0) return 0;
    if (scores[x] > 0) {
      const rateX = scores[x] / Math.max(1, FIELD_APPEARANCE_COUNT[x]);
      const rateY = scores[y] / Math.max(1, FIELD_APPEARANCE_COUNT[y]);
      if (rateY !== rateX) return rateY - rateX;
    }
    return (
      deterministicTieRank(profileSeed, `field:${y}`) -
      deterministicTieRank(profileSeed, `field:${x}`)
    );
  });
  const primaryField = sortedFields[0];
  const secondaryField = sortedFields[1];

  const match1: TraitKey = type1 === 'Z' ? 'C' : type1 === 'C' ? 'Z' : 'C';
  const match2: TraitKey = type2 === 'D' ? 'I' : type2 === 'I' ? 'D' : 'I';

  const myField1 = FIELD_DATA[primaryField];
  const myField2 = FIELD_DATA[secondaryField];

  return {
    finalCode,
    primaryField,
    secondaryField,
    primaryTrait,
    secondaryTrait,
    tertiaryTrait,
    fieldTitle1: myField1.title,
    fieldTitle2: myField2.title,
    fieldEmoji1: myField1.emoji,
    fieldDesc1: myField1.desc,
    letters,
    matchTraits: [match1, match2],
    scores,
  };
}

export function getRecommendedJobNames(result: MbtiResult): string[] {
  const combined = new Set<string>([
    ...JOB_LIST[result.primaryField],
    ...JOB_LIST[result.secondaryField],
  ]);
  return Array.from(combined).slice(0, 6);
}
