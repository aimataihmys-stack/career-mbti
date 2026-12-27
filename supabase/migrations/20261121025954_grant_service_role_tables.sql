-- Supabase 신규 프로젝트 기본값(auto-grant off) 대응:
-- 앱은 서버(service_role)에서만 DB에 접근하므로 service_role에만 명시적 권한을 부여하고
-- anon / authenticated 권한은 차단 상태를 유지한다.

grant usage on schema public to service_role;

grant select, insert, update, delete on table
  public.classes,
  public.usage_counters,
  public.dream_cards,
  public.careernet_cache,
  public.rate_buckets
to service_role;

revoke all on table
  public.classes,
  public.usage_counters,
  public.dream_cards,
  public.careernet_cache,
  public.rate_buckets
from public, anon, authenticated;
