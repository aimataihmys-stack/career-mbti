-- service_role은 이미 테이블 권한과 BYPASSRLS를 가진다. 함수 소유자의 권한은 필요 없다.
alter function public.consume_rate_bucket(text, integer, integer) security invoker;
alter function public.consume_rate_bucket(text, integer, integer) set search_path = '';
revoke execute on function public.consume_rate_bucket(text, integer, integer)
  from public, anon, authenticated;
grant execute on function public.consume_rate_bucket(text, integer, integer) to service_role;

-- 기존 프로젝트에 같은 이름의 공개 버킷이 있으면 운영자가 먼저 확인한다.
do $$
begin
  if (select count(*) from storage.buckets
      where id in ('moodboards', 'songs') and public is false) <> 2 then
    raise exception 'Expected private storage buckets moodboards and songs';
  end if;
end $$;
