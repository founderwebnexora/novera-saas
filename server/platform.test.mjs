import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
const db = new PGlite({ extensions: { pgcrypto } });
try {
  await db.exec(
    "create role service_role bypassrls;create role authenticated; create role anon;create schema auth;grant usage on schema auth to authenticated; create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz default now(),raw_user_meta_data jsonb); create function auth.uid() returns uuid language sql as 'select current_setting(''request.uid'',true)::uuid';",
  );
  for (const file of [
    'schema.sql',
    'migrations/20261226193000_novera_platform.sql',
    'migrations/20261228142740_owner_autopilot.sql',
    'migrations/20261228143354_autopilot_default.sql',
    'migrations/20261228180000_reserve_assistant_turn.sql',
    'migrations/20261229103000_business_actions.sql',
    'migrations/20261230103000_faster_reply_queue.sql',
    'migrations/20261230113000_hq_founders.sql',
    'migrations/20261230143000_sales_previews.sql',
  ])
    await db.exec(readFileSync('supabase/' + file, 'utf8'));
  const one = async (q) => (await db.query(q)).rows[0];
  const make = async (name) => {
    const u = (
      await one(
        "insert into auth.users(id,email,raw_user_meta_data) values(gen_random_uuid(),'" +
          name +
          "@example.test','{}') returning id",
      )
    ).id;
    const t = (
      await one(
        "insert into tenants(name,slug,created_by) values('" +
          name +
          "','" +
          name +
          "','" +
          u +
          "') returning id",
      )
    ).id;
    const c = (
      await one(
        "insert into contacts(tenant_id,wa_id,full_name) values('" + t + "','123','test') returning id",
      )
    ).id;
    return { t, u, c };
  };
  const a = await make('alpha'),
    b = await make('beta');
  const conv = (t, c) =>
    "insert into conversations(tenant_id,contact_id) values('" + t + "','" + c + "') returning id,mode";
  await assert.rejects(one(conv(a.t, b.c)), /foreign key/);
  const thread = await one(conv(a.t, a.c));
  assert.equal(thread.mode, 'copilot');
  await db.exec(
    "insert into assistants(tenant_id,draft,deployment) values('" +
      a.t +
      "','{}','copilot');insert into messages(tenant_id,conversation_id,message_type,sender_type,source) values('" +
      a.t +
      "','" +
      thread.id +
      "','text','customer','whatsapp_cloud');update background_jobs set next_retry_at=now()",
  );
  assert.equal((await one('select * from claim_reply()')).tenant_id, a.t);
  assert.equal(await one('select * from claim_reply()'), undefined);
  const capture = async (mobile = false, demo = false, body = 'hello', key = crypto.randomUUID()) => {
    // Avoid simulated inbound and outbound rows sharing the same millisecond.
    await new Promise((resolve) => setTimeout(resolve, 20));
    return one(
      "select capture_message('" +
        a.t +
        "','123','" +
        key +
        "','" +
        body +
        "','text',now()," +
        mobile +
        ',' +
        demo +
        ') as ok',
    );
  };
  const init = (
    await one(
      "select start_workspace('" + a.u + '\',\'{"name":"Acme","industry":"Clinic","plan":"self"}\') as id',
    )
  ).id;
  assert.ok(init);
  const session = (await one("insert into demo_sessions(industry) values('Clinic') returning id")).id;
  const k = crypto.randomUUID();
  assert.ok((await capture(false, true, 'Start Novera demo ' + session, k)).ok);
  assert.equal((await capture(false, true, 'Start Novera demo ' + session, k)).ok, false);
  const claim = async () => {
    await db.exec('update background_jobs set next_retry_at=now()');
    return one('select * from claim_reply()');
  };
  const reserve = async (job) =>
    (await one("select reserve_reply('" + job.id + "','" + job.lease + "',1,'reply') id")).id;
  let job = await claim();
  assert.equal(job.payload.demo, session);
  assert.ok(await reserve(job));
  assert.equal(await reserve(job), null);
  await capture(false, true);
  job = await claim();
  await capture(false, true);
  assert.equal(await reserve(job), null);
  job = await claim();
  await capture(true);
  assert.equal((await one("select mode from conversations where id='" + thread.id + "'")).mode, 'copilot');
  assert.equal(await reserve(job), null);
  await db.exec(
    "insert into whatsapp_integrations(tenant_id,webhook_slug,meta_app_id,waba_id,phone_number_id,token_hint,app_secret_hint,webhook_verify_token_hint,encrypted_access_token,token_iv,token_auth_tag,encrypted_app_secret,app_secret_iv,app_secret_auth_tag,encrypted_verify_token,verify_token_iv,verify_token_auth_tag,health_status,webhook_subscribed) values('" +
      a.t +
      "'," +
      "'test',".repeat(16) +
      "'healthy',true);" +
      "update assistants set approved_by='" +
      a.u +
      "',approved=1,published=jsonb_build_object('industry','Retail'),deployment='autopilot' where tenant_id='" +
      a.t +
      "'",
  );
  await capture(true);
  assert.equal((await one("select mode from conversations where id='" + thread.id + "'")).mode, 'autopilot');
  await capture();
  job = await claim();
  await db.exec("update conversations set service_window_expires_at=now()-interval '1 day'");
  assert.equal(await reserve(job), null);
  await capture();
  job = await claim();
  assert.ok(await reserve(job));
  const update = async (fields) =>
    db.exec('update assistants set ' + fields + " where tenant_id='" + a.t + "'");
  await db.exec(
    "insert into tenant_memberships(tenant_id,user_id,role,display_name,email) values('" +
      a.t +
      "','" +
      a.u +
      "','owner','Test','owner@example.test') on conflict do nothing",
  );
  await capture();
  job = await claim();
  const request =
    "select reserve_business_reply('" +
    job.id +
    "','" +
    job.lease +
    "',1,'Checking','{\"kind\":\"payment\",\"automatic\":false}','Needs a price',false) as id";
  assert.ok((await one(request)).id);
  assert.equal((await one(request)).id, null);
  const req = await one('select * from action_requests');
  const decide = async (t, u) =>
    (await one("select decide_request('" + t + "','" + u + "','" + req.id + "','approved') ok")).ok;
  assert.equal(await decide(b.t, a.u), false);
  assert.equal(await decide(a.t, b.u), false);
  assert.equal(await decide(a.t, a.u), true);
  assert.equal(await decide(a.t, a.u), false);
  assert.equal(
    (await one("select ai_summary from contacts where id='" + a.c + "'")).ai_summary,
    'Needs a price',
  );
  await db.exec(`update whatsapp_integrations set meta_catalog_id='42' where tenant_id='${a.t}';
    insert into meta_catalog_cache(tenant_id,meta_catalog_id,retailer_id,name,description,category,price_amount,image_url,inventory,availability) values('${a.t}','42','x','Test item','Test','Products',500,'https://example.test/x',1,'in stock');`);
  await capture();
  assert.ok(
    (
      await one(
        "select next_retry_at-created_at=interval '1 second' as fast from background_jobs where job_type='reply' order by created_at desc limit 1",
      )
    ).fast,
  );
  job = await claim();
  const proposed = `select reserve_business_reply('${job.id}','${job.lease}',1,'Checking','{"kind":"quote","automatic":false,"sku":"x","currency":"INR","total":50000,"quantity":1}','',false) id`;
  await assert.rejects(one(proposed.replace('"automatic":false', '"automatic":true')), /not authorised/);
  assert.ok((await one(proposed)).id);
  const pending = await one("select id from action_requests where state='pending'");
  await db.exec('update meta_catalog_cache set price_amount=501');
  assert.equal(
    (await one(`select decide_request('${a.t}','${a.u}','${pending.id}','approved') ok`)).ok,
    false,
  );
  await db.exec('update meta_catalog_cache set price_amount=500');
  assert.equal(
    (await one(`select decide_request('${a.t}','${a.u}','${pending.id}','approved') ok`)).ok,
    true,
  );
  await capture();
  job = await claim();
  await update("availability='paused'");
  assert.equal(await reserve(job), null);
  await capture();
  assert.equal(await claim(), undefined);
  await update("availability='normal'");
  assert.equal(await reserve(job), null);
  await update("availability='drafts'");
  await capture();
  job = await claim();
  assert.equal(await reserve(job), null);
  await update("availability='paused',resume_at=now()-interval '1 hour'");
  await capture();
  job = await claim();
  assert.ok(await reserve(job));
  // A previous AI reply must predate the start of the closed period even on coarse Windows clocks.
  await new Promise((resolve) => setTimeout(resolve, 30));
  await update("availability='closed',closure_note='reply',resume_at=null");
  await capture();
  job = await claim();
  assert.ok(await reserve(job));
  await capture();
  job = await claim();
  assert.equal(await reserve(job), null);
  await update(
    "availability='normal',weekly=jsonb_build_object(extract(isodow from now() at time zone 'UTC')::int::text,'off')",
  );
  await capture();
  assert.equal(await claim(), undefined);
  await update("weekly='{}'");
  await db.exec(
    "update conversations set mode='human_only',human_until=now()+interval '1 day',prior_mode='copilot'",
  );
  await capture(true);
  await capture();
  assert.equal(await claim(), undefined);
  assert.equal((await one('select mode from conversations')).mode, 'human_only');
  await db.exec("update conversations set human_until=now()-interval '1 hour'");
  await capture();
  job = await claim();
  assert.ok(job);
  assert.equal((await one('select mode from conversations')).mode, 'copilot');
  for (const { t } of [a, b])
    await db.exec(
      "insert into meta_catalog_cache(tenant_id,meta_catalog_id,retailer_id,name,category,description,price_amount,availability,image_url) values('" +
        t +
        "','demo','" +
        t +
        "','Black shirt','shirts','cotton',450,'in stock','')",
    );
  const matches = await db.query("select * from search_products('" + a.t + "','demo','show black shirts')");
  assert.deepEqual(
    matches.rows.map((r) => r.retailer_id),
    [a.t],
  );
  assert.equal(await one("select * from search_products('" + a.t + "','wrong','black')"), undefined);
  const report = (await one("select workspace_report('" + a.t + "',7) as report")).report;
  assert.equal(report.series.length, 7);
  assert.ok(report.Incoming > 0);
  assert.equal((await one("select workspace_report('" + b.t + "',7) as report")).report.Incoming, 0);
  const invite = (
    await one(
      "insert into team_invitations(tenant_id,email,role) values('" +
        a.t +
        "','beta@example.test','agent') returning id",
    )
  ).id;
  const join = async (id) => (await one("select join_team('" + id + "','" + invite + "') as t")).t;
  assert.equal(await join(a.u), null);
  assert.equal(await join(b.u), a.t);
  assert.equal(await join(b.u), null);
  const limit = async () => (await one("select check_quota('test',1,60) as ok")).ok;
  assert.equal(await limit(), true);
  assert.equal(await limit(), false);
  const calendar = (
    await one("insert into booking_calendars(tenant_id,label) values('" + a.t + "','Room') returning id")
  ).id;
  const service = (
    await one("insert into booking_services(tenant_id,name) values('" + a.t + "','Visit') returning id")
  ).id;
  const book = () =>
    one(
      "select reserve_booking('" +
        a.t +
        "','" +
        a.c +
        "','" +
        calendar +
        "','" +
        service +
        "',now()+interval '1 day',now()+interval '25 hours') as id",
    );
  assert.ok((await book()).id);
  await assert.rejects(book(), /Overlapping booking/);
  for (let n = 1; n <= 6; n++) {
    const email = 'staff' + n + '@example.test';
    const u = await one(
      "insert into auth.users(id,email) values(gen_random_uuid(),'" + email + "') returning id",
    );
    const insert = (slot) =>
      one(
        "insert into platform_staff(user_id,email,roles,founder_slot) values('" +
          u.id +
          "','" +
          email +
          "',array['founder']," +
          slot +
          ')',
      );
    if (n <= 5) await insert(n);
    else {
      await assert.rejects(insert(6), /check constraint/);
      await assert.rejects(insert(1), /unique constraint/);
      await assert.rejects(insert('null'), /check constraint/);
    }
  }
  await db.exec('update platform_staff set audit_reader=true where founder_slot=1');
  await assert.rejects(
    db.exec('update platform_staff set audit_reader=true where founder_slot=2'),
    /unique constraint/,
  );
  await db.exec("set request.uid='" + a.u + "';set role authenticated");
  assert.equal((await one('select count(*) from contacts')).count, 1);
  for (const table of [
    'sales_previews',
    'preview_usage',
    'platform_staff',
    'sales_leads',
    'background_jobs',
    'audit_logs',
    'assistants',
    'whatsapp_integrations',
  ])
    await assert.rejects(one('select * from ' + table), /permission denied/);
  for (const table of ['messages', 'conversations', 'tenants', 'usage_events'])
    await assert.rejects(one('delete from ' + table), /permission denied/);
  await assert.rejects(one('select * from claim_reply()'), /permission denied/);
  await db.exec('reset role');
  await db.exec(readFileSync('supabase/migrations/20270101090000_customer_reviews.sql', 'utf8'));
  await db.exec(readFileSync('supabase/migrations/20270102022952_conversation_controls.sql', 'utf8'));
  await db.exec(readFileSync('supabase/migrations/20270102164712_independent_chat.sql', 'utf8'));
  await (await import('./reviews.test.mjs')).testReviews(db, make);
  console.log('Passed schema, ownership, role grants, foreign keys, RLS and single-claim queue checks');
} catch (e) {
  console.error(e.stack?.split('\n').slice(-3));
  console.error(
    e.message,
    e.detail,
    e.where,
    e.position,
    e.query?.slice(e.position - 110, Number(e.position) + 80),
  );
  process.exitCode = 1;
} finally {
  await db.close();
}
