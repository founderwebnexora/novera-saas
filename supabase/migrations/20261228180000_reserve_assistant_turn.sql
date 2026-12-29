-- Keep the send reservation, clarification marker and staff takeover atomic.
create function public.reserve_assistant_turn(job uuid, token uuid, version integer, answer text, turn text)
returns uuid language plpgsql security invoker set search_path = '' as $$
declare
  mid uuid;
  workspace uuid;
  thread uuid;
begin
  if turn is null or turn not in ('clarification', 'handoff') then
    raise exception 'Invalid assistant turn';
  end if;

  -- Reuse the normal tenant, lease, latest message, approval and duplicate checks.
  mid := public.reserve_reply(job, token, version, answer);
  if mid is null then return null; end if;

  update public.messages
    set metadata = metadata || jsonb_build_object('turn', turn)
    where id = mid and sender_type = 'ai' and not is_test
    returning tenant_id, conversation_id into strict workspace, thread;

  if turn = 'handoff' then
    update public.conversations
      set mode = 'human_only', human_until = null, prior_mode = 'autopilot',
          needs_response = true, updated_at = now()
      where tenant_id = workspace and id = thread and mode = 'autopilot';
    if not found then raise exception 'Chat is no longer automatic'; end if;

    insert into public.audit_logs (tenant_id, actor, action, entity_type, entity_id)
      values (workspace, 'assistant', 'handoff', 'conversation', thread);
  end if;
  return mid;
end $$;
revoke all on function public.reserve_assistant_turn(uuid,uuid,integer,text,text) from public, anon, authenticated;
grant execute on function public.reserve_assistant_turn(uuid,uuid,integer,text,text) to service_role;
