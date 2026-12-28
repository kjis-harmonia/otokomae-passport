-- 12/28 慶一郎さん「ログインでつまずく不具合を徹底的に潰して」：アプリを入れ直した・機種変更した方を、会員番号を変えずに元の会員へつなぐ
--   今までの会員復旧（staff_recover_member）は会員番号を新しい端末の番号に付け替えるので、ご予約・ガチャの景品などが前の番号に残っていた。
--   こちらは端末側に元の会員のログインを渡すだけ。会員・チケット・予約・銀Pay の行は動かさない。
--   引き継ぎ用QR（端末だけが知る秘密値つき・5分）を店頭で読み、スタッフが会員を選んだときだけ通る。受け取りは今の customer_store_access_claim のまま。
-- 戻し方：supabase/rollback/20261228_store_link_member_off.sql（画面を前の版に戻してから）
create or replace function public.staff_link_store_request(p_staff text, p_request_id uuid, p_user_id text, p_staff_name text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare r app_private.customer_store_requests; c public.customers;
begin
  perform app_private.assert_staff(p_staff);
  if nullif(btrim(p_staff_name),'') is null or length(p_staff_name)>100 then raise exception 'staff_name_required'; end if;
  select * into r from app_private.customer_store_requests where id=p_request_id and expires_at>now() for update;
  if r.id is null then return '{"error":"store_request_invalid"}'; end if;
  select * into c from public.customers where user_id=p_user_id for update;
  if c.id is null then return '{"error":"customer_not_found"}'; end if;
  -- 返事が消えて押し直したとき：同じ会員なら成功、別の会員には変えない
  if r.state in ('approved','claimed') then
    return case when r.customer_id=c.id then '{"ok":true}'::jsonb else '{"error":"store_request_invalid"}'::jsonb end;
  end if;
  -- その端末にもう別の会員がいるときは、つながない（別の会員として登録済み）
  if r.original_user_id<>c.user_id and (r.customer_id is not null or exists(select 1 from public.customers where user_id=r.original_user_id)) then
    return '{"error":"device_has_member"}';
  end if;
  insert into app_private.customer_store_verifications(customer_id,verified_by,staff_session_hash)
    values(c.id,btrim(p_staff_name),app_private.sha256_hex(p_staff)) on conflict(customer_id) do nothing;
  -- 前の端末のログインは止める（なくした端末で使われないように。6桁コードの引き継ぎと同じ）
  update app_private.customer_sessions set revoked_at=now() where user_id=c.user_id and revoked_at is null;
  update app_private.customer_store_requests
    set customer_id=c.id, original_user_id=c.user_id, state='approved', approved_by=btrim(p_staff_name), staff_session_hash=app_private.sha256_hex(p_staff)
    where id=r.id;
  return '{"ok":true}';
end $$;
revoke all on function public.staff_link_store_request(text,uuid,text,text) from public;
grant execute on function public.staff_link_store_request(text,uuid,text,text) to anon, authenticated;
