-- Vercel 서버에서만 접근한다. 브라우저용 RLS 정책은 두지 않는다.
create extension if not exists pgcrypto;

-- 학급 (오픈 모드: PUBLIC01 한 행만 런타임 upsert됨)
create table if not exists public.classes (
  id uuid primary key default gen_random_uuid(),
  class_code text not null unique,
  class_name text,
  daily_image_quota integer not null default 999999,
  daily_text_quota integer not null default 999999,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);
alter table public.classes enable row level security;

-- 기존 스키마 호환용. 현재 한도는 rate_buckets에서 처리한다.
create table if not exists public.usage_counters (
  class_id uuid not null references public.classes(id),
  usage_date date not null,
  kind text not null,
  used integer not null default 0,
  primary key (class_id, usage_date, kind)
);
alter table public.usage_counters enable row level security;

-- 무드보드 카드
create table if not exists public.dream_cards (
  id uuid primary key default gen_random_uuid(),
  class_id uuid references public.classes(id),
  nickname text,
  mbti_code text,
  dream_job text,
  image_path text,
  share_to_gallery boolean not null default false,
  edit_token_hash text,
  audio_path text,
  song_title text,
  lyrics text,
  qr_image_path text,
  qr_deployed boolean not null default false,
  music_link text,
  roadmap jsonb,
  roadmap_pdf_path text,
  roadmap_pdf_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists dream_cards_gallery_idx
  on public.dream_cards (share_to_gallery, created_at desc);
alter table public.dream_cards enable row level security;

-- 커리어넷 API 캐시
create table if not exists public.careernet_cache (
  cache_key text primary key,
  payload jsonb,
  expires_at timestamptz not null
);
alter table public.careernet_cache enable row level security;

-- 인스턴스 공유 레이트리밋 (고정 윈도우 카운터)
create table if not exists public.rate_buckets (
  bucket text primary key,
  window_start timestamptz not null,
  count integer not null default 0
);
alter table public.rate_buckets enable row level security;

-- consume_rate_bucket(p_bucket, p_limit, p_window_seconds)
--  → {allowed, retry_after}. 호출부 계약(ratelimit.js):
--  row.allowed !== false 허용 / row.retry_after(초) 숫자면 Retry-After 힌트.
create or replace function public.consume_rate_bucket(
  p_bucket text, p_limit integer, p_window_seconds integer
) returns table (allowed boolean, retry_after numeric)
language plpgsql security definer set search_path = public as $$
declare
  v_now timestamptz := now();
  v_row public.rate_buckets;
begin
  insert into public.rate_buckets as rb (bucket, window_start, count)
  values (p_bucket, v_now, 1)
  on conflict (bucket) do update set
    window_start = case
      when rb.window_start + make_interval(secs => p_window_seconds) <= v_now
      then v_now else rb.window_start end,
    count = case
      when rb.window_start + make_interval(secs => p_window_seconds) <= v_now
      then 1 else rb.count + 1 end
  returning * into v_row;

  allowed := v_row.count <= p_limit;
  retry_after := case when allowed then null else
    greatest(1, ceil(extract(epoch from (v_row.window_start + make_interval(secs => p_window_seconds) - v_now))))
  end;
  return next;
end $$;

-- 공유 카운터는 service_role에서만 호출한다.
revoke execute on function public.consume_rate_bucket(text, integer, integer) from public, anon, authenticated;
grant execute on function public.consume_rate_bucket(text, integer, integer) to service_role;

-- 비공개 스토리지 버킷 (무드보드 포스터·썸네일·로드맵 PDF / 진로송 오디오)
insert into storage.buckets (id, name, public)
  values ('moodboards', 'moodboards', false)
  on conflict do nothing;
insert into storage.buckets (id, name, public)
  values ('songs', 'songs', false)
  on conflict do nothing;
