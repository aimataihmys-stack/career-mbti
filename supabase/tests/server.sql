-- 빈 테스트 프로젝트에서 마이그레이션 후 실행한다. 생성한 행은 마지막에 되돌린다.
begin;
do $$
declare
  t regclass;
  r text;
begin
  if (select count(*) from storage.buckets
      where id in ('moodboards', 'songs') and public is false) <> 2 then
    raise exception 'Missing private storage buckets';
  end if;
  foreach r in array array['anon', 'authenticated'] loop
    if has_function_privilege(r, 'public.consume_rate_bucket(text,integer,integer)', 'EXECUTE') then
      raise exception 'Unexpected RPC grant for %', r;
    end if;
    foreach t in array array['public.classes', 'public.dream_cards', 'public.careernet_cache',
                            'public.rate_buckets', 'public.usage_counters']::regclass[] loop
      if not (select relrowsecurity from pg_class where oid = t)
         or has_table_privilege(r, t, 'SELECT, INSERT, UPDATE, DELETE') then
        raise exception 'Check RLS and grants for %, %', t, r;
      end if;
    end loop;
  end loop;
end $$;

set local role service_role;
do $$
declare
  class_uuid uuid;
  card_uuid uuid;
  item record;
  bucket_name text := gen_random_uuid()::text;
begin
  insert into public.classes (class_code, class_name, daily_image_quota, daily_text_quota, is_active)
    values (bucket_name, 'test', 1, 1, true)
    on conflict (class_code) do nothing returning id into strict class_uuid;
  insert into public.dream_cards (class_id, nickname, mbti_code, dream_job, image_path, edit_token_hash)
    values (class_uuid, 'test', 'ZDLOWR', '개발자', 'moodboards/test.jpg', 'test')
    returning id, share_to_gallery, qr_deployed into strict item;
  if item.share_to_gallery is not false or item.qr_deployed is not false then
    raise exception 'Card must start private';
  end if;
  card_uuid := item.id;
  update public.dream_cards
    set audio_path = 'songs/test.wav', song_title = 'test', lyrics = '{"title":"test"}',
        qr_image_path = 'moodboards/qr.jpg', qr_deployed = true, music_link = null,
        roadmap = '{"v":1}', roadmap_pdf_path = 'moodboards/test.pdf', roadmap_pdf_at = now()
    where id = card_uuid and audio_path is null;
  perform id, created_at, roadmap->>'v' from public.dream_cards
    where id = card_uuid and roadmap->>'v' = '1' and lyrics::jsonb->>'title' = 'test';
  if not found then raise exception 'Card round trip failed'; end if;

  insert into public.careernet_cache (cache_key, payload, expires_at)
    values (bucket_name, '[]', now()) on conflict (cache_key) do update set payload = excluded.payload;
  select * into strict item from public.consume_rate_bucket(bucket_name, 1, 60);
  if item.allowed is not true then raise exception 'Expected first use'; end if;
  select * into strict item from public.consume_rate_bucket(bucket_name, 1, 60);
  if item.allowed is not false or item.retry_after is distinct from 60::numeric then
    raise exception 'Expected retry_after in seconds';
  end if;
  update public.rate_buckets set window_start = now() - interval '1 minute' where bucket = bucket_name;
  select * into strict item from public.consume_rate_bucket(bucket_name, 1, 60);
  if item.allowed is not true then raise exception 'Expected reset'; end if;
end $$;
rollback;
