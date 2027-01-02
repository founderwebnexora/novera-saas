import assert from 'node:assert/strict';
export async function testReviews(db, make) {
  const { t, u } = await make('review');
  const one = async (sql, args = []) => (await db.query(sql, args)).rows[0];
  const call = async (who, cmd) => (await one('select review_action($1,$2,$3) value', [t, who, cmd])).value;
  const list = async (who, section, thread = null) =>
    (await one("select review_list($1,$2,$3,'',0,$4) value", [t, who, section, thread])).value;
  const agent = async (name, sup = false) => {
    const user = (
      await one('insert into auth.users(id,email) values(gen_random_uuid(),$1) returning id', [
        name + '@example.test',
      ])
    ).id;
    const invite = (
      await one(
        "insert into team_invitations(tenant_id,email,role,supervisor) values($1,$2,'agent',$3) returning id",
        [t, name + '@example.test', sup],
      )
    ).id;
    await db.exec('set role service_role');
    assert.equal((await one('select join_team($1,$2) as joined', [u, invite])).joined, null);
    assert.equal((await one('select join_team($1,$2) as joined', [user, invite])).joined, t);
    assert.equal((await one('select join_team($1,$2) as joined', [user, invite])).joined, null);
    await db.exec('reset role');
    const { id } = await one('select id from tenant_memberships where user_id=$1', [user]);
    return { user, id };
  };
  const owner = (await list(u, 'team')).staff[0].id;
  const a = await agent('sara'),
    b = await agent('ahmed'),
    s = await agent('supervisor', true);
  const inbound = async (phone, msg) =>
    one("select capture_message($1,$2,gen_random_uuid()::text,$3,'text',now(),false,false)", [t, phone, msg]);
  await inbound('4411111111', 'Can I speak with a human?');
  const request = (await list(u, 'queue')).rows[0];
  assert.equal(request.assigned_to, owner);
  const thread = request.conversation_id;
  assert.equal((await list(a.user, 'threads', thread)).length, 0);
  assert.equal((await list(s.user, 'threads', thread)).length, 1);
  await assert.rejects(list(a.user, 'profile', thread), /Access denied/);
  const policy = {
    action: 'policy',
    strategy: 'dedicated',
    target: a.id,
    reminder: 5,
    supervisor_after: 10,
    owner_after: 15,
  };
  await assert.rejects(call(s.user, policy));
  await call(u, policy);
  await inbound('4422222222', 'I want to return this pair and cancel my appointment');
  const work = (await list(a.user, 'queue')).rows;
  assert.equal(work.length, 2);
  const msg = work[0],
    other = msg.conversation_id;
  const act = (action, revision, extras = {}) =>
    call(a.user, { thread: other, action, request: msg.id, revision, ...extras });
  await act('claim', 1);
  await assert.rejects(act('claim', 1), /Review changed/);
  await assert.rejects(
    call(b.user, { thread: other, action: 'claim', request: msg.id, revision: 2 }),
    /Access denied/,
  );
  await act('wait', 2, {
    state: 'waiting_customer',
    until: new Date(Date.now() + 3600000).toISOString(),
    note: 'Need photo',
  });
  assert.equal((await list(a.user, 'waiting')).total, 1);
  await inbound('4422222222', 'Here you go');
  assert.equal((await list(a.user, 'waiting')).total, 0);
  await act('resolve', 4, { note: 'Exchange agreed' });
  await one("update conversations set mode='autopilot' where id=$1", [other]);
  assert.equal((await one('select mode from conversations where id=$1', [other])).mode, 'human_only');
  await act('reopen', 5, { note: 'Returned again' });
  await call(u, { action: 'remove', target: a.id });
  assert.equal((await list(u, 'team')).policy.strategy, 'owner');
  assert.ok((await list(u, 'queue')).rows.every((x) => x.assigned_to === owner));
  await one('update customer_requests set due_at=now(),next_alert=now() where id=$1', [msg.id]);
  await one('select review_tick()');
  assert.equal((await one('select escalation from customer_requests where id=$1', [msg.id])).escalation, 3);
  assert.ok(
    (await list(u, 'profile', other)).events.some((e) => e.actor_id === a.id && e.event === 'resolve'),
  );
  // Re-run under API privileges, including direct attempts to bypass assignment checks.
  await db.exec('set role service_role');
  const send = (member, revision, seen = request.source_id) =>
    one(
      "insert into messages(tenant_id,conversation_id,sender_type,sender_member_id,message_type,body,metadata,delivery_status) values($1,$2,'human',$3,'text','test',$4,'queued') returning id",
      [t, thread, member, { seen_id: seen, review_id: request.id, review_version: revision }],
    );
  await assert.rejects(send(b.id, 1), /Assignment changed/);
  await assert.rejects(send(owner, 1, null), /Review changed/);
  const sent = await send(owner, 1);
  await assert.rejects(send(owner, 1, sent.id), /Review changed/);
  await one("update messages set delivery_status='sent' where id=$1", [sent.id]);
  assert.equal((await list(u, 'profile', thread)).reviews[0].state, 'in_progress');
  await one("update messages set delivery_status='failed' where id=$1", [sent.id]);
  const failure = (await list(u, 'queue')).rows.find((x) => x.kind === 'send_failure');
  assert.ok(failure);
  // A provider or worker update may reference the sender, but is not a staff action.
  const failureActor = await one(
    "select actor_id from customer_events where request_id=$1 and event='opened'",
    [failure.id],
  );
  assert.equal(failureActor.actor_id, null);
  assert.ok(
    (await list(u, 'profile', thread)).events.some((e) => e.event === 'reply failed' && e.actor_id === owner),
  );
  const ownerCmd = (cmd) => call(u, { thread, ...cmd });
  const rem = await ownerCmd({
    action: 'create',
    kind: 'follow_up',
    until: new Date(Date.now() + 3600000).toISOString(),
    note: 'call later',
  });
  assert.equal((await list(u, 'follow_up')).rows[0].id, rem.request);
  await ownerCmd({ action: 'assign', previous: owner, target: b.id, note: 'new representative' });
  await assert.rejects(
    ownerCmd({ action: 'assign', previous: owner, target: owner, note: 'stale' }),
    /Assignment changed/,
  );
  assert.equal((await list(b.user, 'mine')).rows[0].id, thread);
  await call(u, { ...policy, target: undefined, strategy: 'round_robin' });
  await inbound('4491111111', 'Need advice');
  await inbound('4492222222', 'Need help');
  const reps = (await list(u, 'all')).rows
    .filter((x) => x.wa_id.startsWith('449'))
    .map((x) => x.assigned_member_id);
  assert.equal(new Set(reps).size, 2);
  await call(u, { ...policy, target: undefined, strategy: 'least_busy' });
  await call(b.user, { action: 'duty', target: b.id, duty: 'away' });
  await inbound('4493333333', 'Can you give me a discount?');
  assert.equal((await list(u, 'all')).rows.find((x) => x.wa_id === '4493333333').assigned_member_id, s.id);
  await inbound('4494444444', 'Could you do 23k if I collect today?');
  const offer = (await list(u, 'queue')).rows.find((x) => x.wa_id === '4494444444');
  assert.equal(offer.kind, 'discount');
  const target = { thread: offer.conversation_id, request: offer.id, revision: offer.revision };
  await call(s.user, { ...target, action: 'claim' });
  const readOffer = async () => (await list(s.user, 'thread', target.thread)).reviews[0];
  assert.equal((await readOffer()).decision_state, null);
  const decide = {
    ...target,
    revision: 2,
    action: 'discount_decision',
    decision: 'approved',
    note: 'INR 23,000 for pickup today',
  };
  await assert.rejects(call(s.user, decide), /Access denied/);
  await call(u, decide);
  const decided = await readOffer();
  assert.equal(decided.decision_state, 'approved');
  assert.equal(decided.decided_by, owner);
  assert.equal(decided.assigned_to, s.id);
  assert.equal(decided.decision_note, decide.note);
  assert.ok(decided.decision_time);
  await assert.rejects(call(u, { ...decide, revision: 3 }), /Review changed/);
  await call(s.user, { ...target, revision: 3, action: 'resolve', note: 'Handled' });
  await call(s.user, { ...target, revision: 4, action: 'reopen', note: 'Different terms' });
  assert.equal((await readOffer()).decision_state, null);
  await one(
    'insert into assistants(tenant_id,draft,weekly) values($1,\'{"timezone":"UTC"}\',\'{"1":"09:00-17:00","2":"09:00-17:00"}\')',
    [t],
  );
  const due = await one("select private.review_due($1,'2027-01-04T16:58:00Z',5,false) as d", [t]);
  assert.equal(new Date(due.d).toISOString(), '2027-01-05T09:03:00.000Z');
  const added = await call(u, { action: 'add', note: 'Sample', phone: '4412111234' });
  await call(u, { thread: added.thread, action: 'stage', value: 'qualified' });
  await one(
    "insert into internal_notes(tenant_id,conversation_id,author_member_id,content) values ($1,$2,$3,'private')",
    [t, added.thread, owner],
  );
  assert.equal((await list(u, 'profile', added.thread)).notes[0].content, 'private');
  await one('select review_tick()');
  await one(
    "update assistants set weekly='{}', deployment='autopilot',approved=revision,published='{\"industry\":\"Retail\"}' where tenant_id=$1",
    [t],
  );
  async function job(text, phone) {
    await inbound(phone, text);
    return one(
      "update background_jobs set status='running',lease=gen_random_uuid(),reserved_until=now()+interval '1 minute' where tenant_id=$1 and status='queued' returning id,lease,conversation_id,message_id",
      [t],
    );
  }
  const first = await job('Could you check a custom finish?', '4487777777');
  assert.ok(first);
  assert.ok(
    (await one("select reserve_assistant_turn($1,$2,1,'Checking','handoff') id", [first.id, first.lease])).id,
  );
  const hold = (await list(u, 'thread', first.conversation_id)).reviews[0];
  assert.equal(hold.source_id, first.message_id);
  assert.equal(hold.kind, 'verification');
  const second = await job('Can I pay now?', '4487777778');
  assert.ok(
    (
      await one("select reserve_business_reply($1,$2,1,'Checking',$3,'',false) id", [
        second.id,
        second.lease,
        { kind: 'payment', automatic: false },
      ])
    ).id,
  );
  const proposal = (await list(u, 'profile', second.conversation_id)).reviews[0];
  assert.equal(proposal.assigned_to, owner);
  const close = {
    action: 'resolve',
    request: proposal.id,
    thread: second.conversation_id,
    revision: 1,
    note: 'Handled',
  };
  await assert.rejects(call(u, close), /approval pending/);
  assert.equal(
    (await one("select decide_request($1,$2,$3,'declined') decided", [t, u, proposal.proposal_id])).decided,
    true,
  );
  await call(u, { ...close, revision: 2 });
  const decidedProposal = (await list(u, 'thread', second.conversation_id)).reviews[0];
  assert.equal(decidedProposal.decision_state, 'declined');
  assert.equal(
    decidedProposal.decision_maker,
    (await list(u, 'team')).staff.find((x) => x.id === owner).name,
  );
  assert.ok((await list(u, 'resolved')).rows.some((r) => r.id === proposal.id));
  await call(u, { ...policy, target: undefined, strategy: 'owner' });
  const testChat = (await call(u, { action: 'add', phone: '4470023222', note: 'Control test' })).thread;
  const controlState = () =>
    one('select mode,control_version,takeover_by,resume_at from conversations where id=$1', [testChat]);
  const switchTo = async (value, actor = u, extra = {}) =>
    one('select chat_control($1,$2,$3)', [
      t,
      actor,
      { value, thread: testChat, version: (await controlState()).control_version, ...extra },
    ]);
  const expire = async () => {
    await one("update conversations set resume_at=now()-interval '1 minute' where id=$1", [testChat]);
    await one('select review_tick()');
  };
  await assert.rejects(switchTo('policy', s.user, { minutes: 5, agents: true }), /Access denied/);
  await assert.rejects(switchTo('takeover', b.user), /Access denied/);
  await switchTo('policy', u, { minutes: 7, agents: false });
  await switchTo('takeover');
  await assert.rejects(switchTo('review', u, { version: 0 }), /changed/);
  await expire();
  assert.equal((await controlState()).takeover_by, owner);
  await switchTo('review');
  assert.ok((await controlState()).resume_at);
  await expire();
  assert.equal((await controlState()).mode, 'autopilot');
  await one(
    "insert into messages(tenant_id,conversation_id,sender_member_id,sender_type,body,message_type,delivery_status) values ($1,$2,$3,'human','hi','text','queued')",
    [t, testChat, owner],
  );
  assert.equal((await controlState()).mode, 'human_only');
  await one("update messages set delivery_status='sent' where conversation_id=$1", [testChat]);
  assert.ok((await controlState()).resume_at);
  await inbound('4470023222', 'Final discount');
  assert.deepEqual(
    (await list(u, 'thread', testChat)).reviews.map((r) => r.kind),
    ['discount'],
  );
  assert.ok((await list(u, 'reviewing')).rows.some((r) => r.id === testChat));
  await expire();
  assert.equal((await controlState()).mode, 'human_only');
  await assert.rejects(switchTo('autopilot'), /changed/);
  await call(u, {
    action: 'create',
    thread: testChat,
    kind: 'follow_up',
    note: 'Check next week',
    until: new Date(Date.now() + 86400000).toISOString(),
  });
  assert.ok((await list(u, 'follow_up')).rows.some((r) => r.conversation_id === testChat));
  assert.equal(
    ((await list(u, 'waiting')).rows || []).some((r) => r.kind === 'follow_up'),
    false,
  );
  // Three simultaneous requests, a closed drawer selection and one ongoing chat.
  const reviews = async () => (await list(u, 'thread', testChat)).reviews || [];
  const latest = async () => (await one('select id from messages where conversation_id=$1 order by created_at desc,id desc limit 1',[testChat])).id;
  const handBack = async (actor = u, extras = {}) => switchTo('autopilot', actor, {seenId: await latest(), handled: true, ...extras});
  const queueText = async (mid=owner, link={}) => one(
    "insert into messages(tenant_id,conversation_id,sender_member_id,sender_type,body,message_type,metadata,delivery_status) values ($1,$2,$3,'human','I can help','text',$4,'queued') returning id",
    [t,testChat,mid,{seen_id: await latest(),...link}]);
  const delivered = async (mid=owner) => one("update messages set delivery_status='sent' where id=$1",[(await queueText(mid)).id]);
  const incoming = msg => inbound('4470023222',msg);
  const byKind = async kind => (await reviews()).find(r=>r.kind===kind && r.state!=='resolved');
  const resolve = async kind => {
    const r = await byKind(kind);
    await call(u,{thread:testChat,action:'resolve',request:r.id,revision:r.revision,note:'Handled separately'});
  };
  await handBack();
  assert.equal((await controlState()).mode,'autopilot');
  assert.equal((await byKind('discount')).decision,null);
  await incoming('What is your best price?');
  assert.equal((await controlState()).mode,'human_only');
  assert.equal((await reviews()).filter(x=>x.kind==='discount').length,1);
  const closed = await byKind('discount');
  await resolve('discount');
  await incoming('I want to return this product and get a refund. Also, can you arrange pickup?');
  const kinds = async () => (await reviews()).filter(r=>r.state!=='resolved'&&r.kind!=='follow_up').map(r=>r.kind).sort();
  assert.deepEqual(await kinds(),['delivery','refund','return']);
  const original = await byKind('return');
  await assert.rejects(queueText(owner,{review_id:closed.id,review_version:closed.revision}),/changed/);
  await assert.rejects(queueText(a.id),/Assignment changed/);
  await assert.rejects(queueText(owner,{seen_id:closed.source_id}),/Review changed/);
  const outbound = await queueText();
  await assert.rejects(handBack(),/sending/);
  await one("update messages set delivery_status='sent' where id=$1",[outbound.id]);
  assert.equal((await byKind('return')).revision,original.revision);
  await switchTo('takeover');
  await assert.rejects(queueText(s.id),/takeover/);
  await delivered();
  await resolve('delivery');
  await expire();
  assert.equal((await controlState()).takeover_by,owner);
  await switchTo('review');
  await expire();
  assert.equal((await controlState()).mode,'autopilot');
  assert.deepEqual(await kinds(),['refund','return']);
  assert.ok((await list(u,'reviewing')).rows.some(x=>x.id===testChat));
  await incoming('When are you open?');
  assert.ok(await one("select id from background_jobs where message_id=$1 and job_type='reply'",[await latest()]));
  await switchTo('review');
  const stale = await latest();
  await incoming('Can you check that again?');
  await assert.rejects(handBack(u,{seenId:stale}),/changed/);
  await assert.rejects(handBack(u,{handled:false}),/changed/);
  await handBack();
  assert.deepEqual(await kinds(),['refund','return']);
  await delivered();
  await incoming('Let me ask my brother, and will inform you.');
  assert.ok((await controlState()).resume_at);
  await expire();
  assert.equal((await controlState()).mode,'autopilot');
  await incoming('I want to speak to a human');
  await assert.rejects(handBack(),/human_required/);
  await delivered((await byKind('human')).assigned_to);
  await handBack();
  assert.deepEqual(await kinds(),['refund','return']);
  await switchTo('takeover');
  await incoming('stop');
  await assert.rejects(handBack(),/opt_out/);
  assert.equal((await controlState()).takeover_by,owner);
  console.log('Independent replies, concurrent tasks, idle return, stale handback, consent and exclusive takeover passed');
  console.log(
    'Conversation control, takeover, direct reply, safe expiry, negotiation and queue separation passed',
  );
  await one(
    "insert into contacts(tenant_id,wa_id,full_name) select $1, '500000'||n,'Test '||n from generate_series(1,510) n",
    [t],
  );
  await one(
    "insert into conversations(tenant_id,contact_id) select tenant_id,id from contacts where tenant_id=$1 and wa_id like '500000%'",
    [t],
  );
  assert.ok((await list(u, 'threads', first.conversation_id)).includes(first.conversation_id));
  assert.ok((await list(u, 'queue')).rows.some((r) => r.id === hold.id));
  assert.equal((await list(u, 'all')).rows.length, 20);
  await db.exec('reset role;set role authenticated');
  for (const table of [
    'contacts',
    'conversations',
    'messages',
    'bookings',
    'customer_requests',
    'customer_events',
    'routing_policies',
  ])
    await assert.rejects(one('select * from ' + table), /permission denied/);
  await assert.rejects(list(u, 'team'), /permission denied/);
  await db.exec('reset role');
  console.log('Passed scoped reviews, handoff, claims, queue, clock and staff removal');
}
