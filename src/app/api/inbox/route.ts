import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const authorization = request.headers.get("authorization") ?? "";
  const accessToken = authorization.startsWith("Bearer ")
    ? authorization.slice(7)
    : "";
  const url = process.env.SUPABASE_URL;
  const secretKey = process.env.SUPABASE_SECRET_KEY;
  if (!url || !secretKey)
    return NextResponse.json(
      { error: "Server Supabase credentials are not configured." },
      { status: 503 },
    );
  if (!accessToken)
    return NextResponse.json(
      { error: "Authentication required." },
      { status: 401 },
    );
  const requestUrl = new URL(request.url);
  const tenantId = requestUrl.searchParams.get("tenantId");
  if (!tenantId)
    return NextResponse.json(
      { error: "Workspace ID is required." },
      { status: 400 },
    );

  const admin = createClient(url, secretKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: userData, error: authError } =
    await admin.auth.getUser(accessToken);
  if (authError || !userData.user)
    return NextResponse.json(
      { error: "Session is invalid or expired." },
      { status: 401 },
    );
  const { data: membership } = await admin
    .from("tenant_memberships")
    .select("role,active,tenants!inner(status)")
    .in("tenants.status", ["active", "onboarding"])
    .eq("tenant_id", tenantId)
    .eq("user_id", userData.user.id)
    .maybeSingle();
  if (
    !membership?.active ||
    !["owner", "admin", "agent"].includes(membership.role)
  ) {
    return NextResponse.json(
      { error: "Workspace access is not allowed." },
      { status: 403 },
    );
  }

  const focus = requestUrl.searchParams.get("conversationId") || null;
  const scope = await admin.rpc("review_list", {
    workspace: tenantId,
    account: userData.user.id,
    section: "threads",
    searchtext: "",
    offsetrows: 0,
    focus,
  });
  if (scope.error || !Array.isArray(scope.data))
    return NextResponse.json(
      { error: "Could not load assigned conversations." },
      { status: 503 },
    );
  const ids: string[] = scope.data;
  if (focus && !ids.includes(focus))
    return NextResponse.json(
      { error: "Access changed. Choose another conversation." },
      { status: 404 },
    );
  if (!ids.length)
    return NextResponse.json({ conversations: [], messages: [] });
  const { data: conversations, error: conversationError } = await admin
    .from("conversations")
    .select(
      "id,mode,lead_stage,assigned_member_id,last_message_preview,last_message_at,service_window_expires_at,unread_count,needs_response,contacts(id,created_at,full_name,wa_id,email,tags,ai_summary),human_until,resume_at,takeover_by,control_version",
    )
    .eq("tenant_id", tenantId)
    .in("id", ids)
    .order("last_message_at", { ascending: false });
  if (conversationError || !conversations.length)
    return NextResponse.json(
      { error: "Could not load inbox." },
      { status: 503 },
    );
  const selected = focus || conversations[0].id;
  const [queue, reviews] = await Promise.all([
    admin
      .from("action_requests")
      .select("conversation_id")
      .eq("tenant_id", tenantId)
      .eq("state", "pending")
      .in("conversation_id", ids),
    admin.rpc("review_list", {
      workspace: tenantId,
      account: userData.user.id,
      section: "thread",
      searchtext: "",
      offsetrows: 0,
      focus: selected,
    }),
  ]);
  if (queue.error || reviews.error)
    return NextResponse.json(
      { error: "Could not load customer reviews." },
      { status: 503 },
    );
  const [thread, jobs, draft] = await Promise.all([
    admin
      .from("messages")
      .select(
        "id,conversation_id,body,sender_type,sender_member_id,source,message_type,created_at,delivery_status,is_test,metadata",
      )
      .eq("tenant_id", tenantId)
      .eq("conversation_id", selected)
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .limit(300),
    admin
      .from("background_jobs")
      .select("id,job_type,status,updated_at")
      .eq("tenant_id", tenantId)
      .eq("conversation_id", selected)
      .order("updated_at", { ascending: false })
      .limit(8),
    admin
      .from("ai_suggestions")
      .select("id,body,message_id")
      .eq("tenant_id", tenantId)
      .eq("conversation_id", selected)
      .eq("status", "draft")
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
  ]);
  if (thread.error)
    return NextResponse.json(
      { error: "Could not load thread." },
      { status: 500 },
    );
  const { data: requests, error: requestError } = await admin
    .from("action_requests")
    .select("id,conversation_id,proposal,state,created_at")
    .eq("tenant_id", tenantId)
    .eq("conversation_id", selected)
    .order("created_at", { ascending: false })
    .limit(250);
  if (requestError && !["PGRST205", "42P01"].includes(requestError.code))
    return NextResponse.json(
      { error: "Could not load approvals." },
      { status: 500 },
    );
  return NextResponse.json({
    pending: queue.data?.map((r) => r.conversation_id) ?? [],
    hold: reviews.data?.hold,
    activity: reviews.data?.activity,
    settings: reviews.data?.settings,
    reviews: reviews.data?.reviews ?? [],
    staff: reviews.data?.staff ?? [],
    requests: requests?.filter((r) => r.conversation_id === selected),
    conversations,
    messages: thread.data?.map(({ metadata, ...m }) => ({
      ...m,
      media: !!metadata?.media_id,
      filename: metadata?.filename,
      latitude: metadata?.latitude,
      longitude: metadata?.longitude,
    })),
    toolActivity: jobs.data || [],
    suggestion:
      draft.data &&
      draft.data.message_id === thread.data?.[0]?.id &&
      conversations?.find((x) => x.id === selected)?.mode !== "human_only"
        ? draft.data
        : null,
  });
}
