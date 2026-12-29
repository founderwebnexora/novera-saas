create or replace function private.schedule_assistant() returns trigger language plpgsql set search_path='' as $$
begin
update public.ai_suggestions set status='expired' where tenant_id=new.tenant_id and conversation_id=new.conversation_id and status='draft';
if new.sender_type='customer' and new.message_type='text' and not exists(select from public.conversations where id=new.conversation_id and mode='human_only') and exists(select from public.assistants where tenant_id=new.tenant_id and deployment<>'off' and private.chat_mode(assistants,now())<>'paused') then
insert into public.background_jobs(tenant_id,job_type,payload,message_id,conversation_id,next_retry_at)
values(new.tenant_id,'reply','{}',new.id,new.conversation_id,now()+interval '1 second');
end if;return new;end $$;
