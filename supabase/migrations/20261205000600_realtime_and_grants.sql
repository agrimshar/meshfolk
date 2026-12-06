-- Realtime and the final grants.

-- ---------------------------------------------------------------------------
-- Realtime
-- ---------------------------------------------------------------------------

-- The app subscribes to these two tables only. Postgres Changes apply each table's RLS for
-- every subscriber: a message reaches the members who may read it, a notification its owner.
alter publication supabase_realtime add table public.messages, public.notifications;

-- Realtime Authorization for private channels. Each member listens on their own topic,
-- "conversation:<conversation uuid>:<user uuid>", joined with { config: { private: true } }, for
-- the "typing" broadcasts from set_typing() and the "read" broadcasts from mark_read(). Only
-- the server sends (realtime.send in those functions, which choose who hears what); the app
-- never broadcasts and never tracks presence, so there is no insert policy and nobody can
-- speak on a channel, as themselves or as anyone else. Only the topic's own user may join,
-- and only while a current member. Every other topic is closed to private joins.
create policy meshfolk_conversation_channel_read on realtime.messages
  for select to authenticated
  using (
    realtime.messages.extension = 'broadcast'
    and private.can_use_conversation_topic((select realtime.topic()))
  );

-- ---------------------------------------------------------------------------
-- Function grants (security requirement 5)
-- ---------------------------------------------------------------------------

-- Start from nothing: no role may execute any function in public or private.
do $$
declare
  f record;
begin
  for f in
    select p.oid::regprocedure as signature
    from pg_catalog.pg_proc p
    where p.pronamespace in ('public'::regnamespace, 'private'::regnamespace)
      and not exists (
        select 1 from pg_catalog.pg_depend d
        where d.classid = 'pg_catalog.pg_proc'::regclass and d.objid = p.oid and d.deptype = 'e'
      )
  loop
    execute format('revoke all on function %s from public, anon, authenticated, service_role', f.signature);
  end loop;
end;
$$;

-- The app's API: signed-in users only.
grant execute on function
  public.update_profile(text, text, text[], integer),
  public.create_qr_token(),
  public.redeem_qr_token(text),
  public.get_network(),
  public.get_profile(uuid),
  public.search_network(text[], text),
  public.get_tips(),
  public.dismiss_tips(text[]),
  public.create_intro_request(uuid, text, text[]),
  public.get_vouch_candidates(uuid),
  public.submit_vouch(uuid, uuid, text),
  public.pass_on_request(uuid),
  public.respond_to_intro(uuid, boolean),
  public.get_inbox(),
  public.get_past_requests(),
  public.open_direct_chat(uuid),
  public.get_chats(),
  public.get_chat(uuid),
  public.mark_read(uuid),
  public.set_typing(uuid, boolean),
  public.set_muted(uuid, boolean),
  public.leave_conversation(uuid),
  public.block_user(uuid),
  public.unblock_user(uuid),
  public.get_blocked(),
  public.report_user(uuid, text, text)
to authenticated;

-- The `ai` Edge Function only (see the comments on the functions).
grant execute on function
  public.ai_network_tags(uuid),
  public.ai_allow_call(uuid, text)
to service_role;

-- RLS policies and Realtime Authorization run these as the signed-in caller. `private` is not
-- exposed by the API, so they cannot be called directly; each reads auth.uid() itself.
grant execute on function
  private.can_read_message(bigint, uuid, uuid, timestamptz),
  private.is_conversation_member(uuid),
  private.can_post_message(uuid),
  private.can_use_conversation_topic(text)
to authenticated;
