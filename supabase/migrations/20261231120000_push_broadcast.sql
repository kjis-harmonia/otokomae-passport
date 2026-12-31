-- お店からの一斉のお知らせ（12/31 慶一郎さん「ポップ通知出せるん？」）
--   送る相手：「銀二郎のお知らせを受け取る」をオンにしている端末だけ
--   決まり：承認の印（approved_at）が無いと全員には送れない・8:00〜21:59（日本時間）だけ・期限（expires_at）を過ぎたら送らない
--   二重に届かない：送る前に端末ごとに記録を取り、取れた端末だけに送る（送信に失敗しても、同じお知らせは送り直さない）
--   メンテナンスカットのお知らせ（notification_log の週1回・1日の上限）には数えない
-- 戻し方：supabase/rollback/20261231_push_broadcast_off.sql（johnny-notify を前の版に戻してから）
create table if not exists app_private.push_broadcasts (
  id          text primary key check (id ~ '^[a-z0-9-]{3,60}$'),
  title       text not null check (length(title) between 1 and 60),
  body        text not null check (length(body) between 1 and 200),
  url         text not null default '/' check (url ~ '^/([^/]|$)'),
  expires_at  timestamptz not null,
  approved_at timestamptz,
  created_at  timestamptz not null default now()
);
create table if not exists app_private.push_broadcast_sent (
  broadcast_id text not null references app_private.push_broadcasts(id),
  endpoint     text not null,
  user_id      text not null,
  claimed_at   timestamptz not null default now(),
  delivered    boolean,
  primary key (broadcast_id, endpoint)
);
alter table app_private.push_broadcasts enable row level security;
alter table app_private.push_broadcast_sent enable row level security;
revoke all on table app_private.push_broadcasts, app_private.push_broadcast_sent from public, anon, authenticated;

/** 次に送る端末を受け取る（最大 p_limit 台）。p_test_user があれば、その人だけに試し送り（承認・記録なし） */
create or replace function public.broadcast_claim_for_sender(p_secret text, p_id text, p_test_user text default null, p_limit int default 50)
returns json language plpgsql security definer set search_path = '' as $$
declare b app_private.push_broadcasts; v_subs json; v_hour int := extract(hour from now() at time zone 'Asia/Tokyo');
begin
  if not exists (select 1 from app_private.notify_secret where secret_hash = app_private.sha256_hex(p_secret)) then raise exception 'forbidden'; end if;
  select * into b from app_private.push_broadcasts where id = p_id;
  if b.id is null then return json_build_object('error', 'not_found'); end if;
  if b.expires_at <= now() then return json_build_object('error', 'expired'); end if;
  if p_test_user is not null then
    select json_agg(json_build_object('endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth)) into v_subs
      from public.push_subscriptions s where s.user_id = p_test_user and s.disabled_at is null;
  else
    if b.approved_at is null then return json_build_object('error', 'not_approved'); end if;
    if v_hour < 8 or v_hour >= 22 then return json_build_object('error', 'quiet_hours'); end if;
    with pick as (
      select s.endpoint, s.user_id from public.push_subscriptions s
      where s.disabled_at is null
        and not exists (select 1 from app_private.push_broadcast_sent x where x.broadcast_id = b.id and x.endpoint = s.endpoint)
      order by s.created_at limit greatest(1, least(p_limit, 100))
    ), got as (
      insert into app_private.push_broadcast_sent (broadcast_id, endpoint, user_id) select b.id, endpoint, user_id from pick
      on conflict do nothing returning endpoint
    )
    select json_agg(json_build_object('endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth)) into v_subs
      from got join public.push_subscriptions s using (endpoint);
  end if;
  return json_build_object('title', b.title, 'body', b.body, 'url', b.url,
    'ttl', greatest(1, floor(extract(epoch from b.expires_at - now()))::int), 'subs', coalesce(v_subs, '[]'::json));
end $$;

/** 送った結果：届いた端末に印を付け、もう使われていない受け取り先は止める */
create or replace function public.broadcast_result_for_sender(p_secret text, p_id text, p_ok text[], p_gone text[])
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from app_private.notify_secret where secret_hash = app_private.sha256_hex(p_secret)) then raise exception 'forbidden'; end if;
  update app_private.push_broadcast_sent set delivered = (endpoint = any(coalesce(p_ok, '{}')))
    where broadcast_id = p_id and delivered is null and endpoint = any(coalesce(p_ok, '{}') || coalesce(p_gone, '{}'));
  update public.push_subscriptions set disabled_at = now(), failed_count = failed_count + 1, updated_at = now()
    where endpoint = any(coalesce(p_gone, '{}')) and disabled_at is null;
end $$;

revoke all on function public.broadcast_claim_for_sender(text, text, text, int), public.broadcast_result_for_sender(text, text, text[], text[]) from public;
grant execute on function public.broadcast_claim_for_sender(text, text, text, int), public.broadcast_result_for_sender(text, text, text[], text[]) to anon, authenticated;
