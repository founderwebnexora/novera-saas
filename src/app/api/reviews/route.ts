import {
  clean,
  endpoint,
  fail,
  member,
  phone,
  quota,
  read,
  requireThat,
  uuid,
} from '../../../lib/backend.ts';

export const POST = endpoint(async ({ db, b, user }) => {
  const workspace = uuid(b.tenantId);
  await member(db, user, workspace);
  const args = { workspace, account: user.id };
  if (b.action === 'list') {
    const section = clean(b.section);
    requireThat(
      [
        'all',
        'mine',
        'inactive',
        'new',
        'reviewing',
        'assigned',
        'waiting',
        'queue',
        'follow_up',
        'resolved',
        'team',
        'profile',
        'badge',
      ].includes(section),
    );
    return read(
      db.rpc('review_list', {
        ...args,
        section,
        searchtext: clean(b.search),
        offsetrows: Math.max(0, Math.min(1000000, Math.trunc(Number(b.offset) || 0))),
        focus: section === 'profile' ? uuid(b.thread) : b.scope ? uuid(b.scope) : null,
      }),
    );
  }
  await quota(db, 'review:' + workspace + ':' + user.id, 120, 60);
  const action = clean(b.action);
  requireThat(
    [
      'add',
      'assign',
      'create',
      'claim',
      'discount_decision',
      'start',
      'wait',
      'resolve',
      'reopen',
      'escalate',
      'reassign',
      'policy',
      'duty',
      'remove',
    ].includes(action),
  );
  const cmd = {
    action,
    thread: b.thread ? uuid(b.thread) : undefined,
    target: b.target ? uuid(b.target) : undefined,
    previous: b.previous ? uuid(b.previous) : undefined,
    request: b.request ? uuid(b.request) : undefined,
    revision: b.revision,
    decision: clean(b.decision),
    kind: clean(b.kind),
    priority: clean(b.priority),
    state: clean(b.state),
    note: clean(b.note, 500),
    until: b.until || undefined,
    duty: clean(b.duty),
    strategy: clean(b.strategy),
    reminder: b.reminder,
    supervisor_after: b.supervisor_after,
    owner_after: b.owner_after,
    phone: action === 'add' ? phone(b.phone) : undefined,
  };
  const { data, error } = await db.rpc('review_action', { ...args, cmd });
  if (error) {
    if (error.code === '23505') fail('That WhatsApp number is already in Customers.', 409);
    if (error.message === 'Access denied') fail();
    if (error.message === 'Owner approval pending') fail('The owner must decide the proposal first.', 409);
    if (error.code === '23514' || error.code === '23502' || error.code.startsWith('22'))
      fail('Check the selected values and escalation times.', 400);
    if (error.message === 'Unavailable assignee') fail('Choose someone available for this assignment.', 409);
    if (error.message === 'Review send pending')
      fail('A message is still pending. Check delivery before resolving.', 409);
    if (error.code === 'P0001')
      fail(
        'The request or assignment changed. Refresh and check the current owner, deadline and status.',
        409,
      );
    return read(Promise.resolve({ data, error }));
  }
  return data;
});
