"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  ArrowLeft,
  Pin,
  SlidersHorizontal,
  ClipboardCheck,
  ArrowDown,
  MessageCircle,
  Search,
  Clock3,
  NotebookPen,
  PanelRight,
  CheckCheck,
  Check,
  FileText,
  Download,
  Send,
  ShoppingBag,
  X,
  Paperclip,
  ChevronRight,
  UserRound,
  Copy,
  Sparkles,
  ImageIcon,
  Mic,
  Film,
  MapPin,
} from "lucide-react";
import { api, issue } from "../../lib/api";
import { dashboardSession } from "../../lib/supabase";
import { documentText, type Proposal } from "../../lib/rules";
import { ReviewPanel, ReviewForm, type Review } from "./Reviews";
import { Templates } from "./Modules";

type Thread = {
  id: string;
  mode: string;
  human_until?: string;
  control_version: number;
  takeover_by?: string;
  assigned_member_id?: string;
  resume_at?: string;
  last_message_at: string;
  last_message_preview: string;
  lead_stage: string;
  unread_count: number;
  needs_response: boolean;
  service_window_expires_at: string;
  contacts: {
    wa_id: string;
    full_name: string;
    email: string;
    tags: string[];
    created_at: string;
    ai_summary: string;
  } | null;
};
type Message = {
  id: string;
  conversation_id: string;
  body: string;
  message_type: string;
  created_at: string;
  sender_type: string;
  source?: string;
  delivery_status: string;
  is_test: boolean;
  media?: boolean;
  filename?: string;
  latitude?: number;
  longitude?: number;
};
type Snapshot = {
  hold?: "sending" | "opt_out" | "human_required";
  activity?: Array<{ event: string; created_at: string; actor_id?: string }>;
  settings?: { minutes: number; agents: boolean };
  reviews?: Review[];
  staff?: any[];
  pending?: string[];
  requests?: Array<{
    id: string;
    conversation_id: string;
    proposal: Proposal;
    state: string;
    created_at: string;
  }>;
  conversations: Thread[];
  messages: Message[];
  toolActivity?: any[];
  suggestion?: any;
  agent?: any;
};
const label: Record<string, string> = {
  image: "Photo",
  video: "Video",
  audio: "Voice message",
  document: "Document",
  location: "Location",
  contacts: "Contact",
  sticker: "Sticker",
  product: "Product",
  product_list: "Catalogue",
  order: "Order",
  unsupported: "Unsupported message",
};
const day = (v: string) =>
  new Date(v).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
const time = (v: string) =>
  new Date(v).toLocaleTimeString(undefined, {
    hour: "numeric",
    minute: "2-digit",
  });
function when(v: string) {
  if (day(v) === day(new Date().toISOString())) return time(v);
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  return day(v) === day(yesterday.toISOString())
    ? "Yesterday"
    : new Date(v).toLocaleDateString(undefined, {
        month: "short",
        day: "numeric",
      });
}
function nameOf(t: Thread) {
  const c = t.contacts;
  if (!c) return "Unknown customer";
  if (c.full_name && c.full_name !== c.wa_id) return c.full_name;
  return ("+" + c.wa_id).replace(/^\+91(\d{5})(\d{5})$/, "+91 $1 $2");
}
function Avatar({ thread: t }: { thread: Thread }) {
  const n = nameOf(t);
  return (
    <span className={"personPic tone" + (t.id.charCodeAt(0) % 5)}>
      {n.startsWith("+") ? (
        <UserRound size={19} />
      ) : (
        n
          .split(/\s+/)
          .slice(0, 2)
          .map((w) => w[0])
          .join("")
          .toUpperCase()
      )}
    </span>
  );
}
function preview(raw: string) {
  const kind = /^\[([\w_]+)\]$/.exec(raw || "")?.[1];
  if (!kind) return raw || "No messages yet";
  const Icon =
    kind === "video"
      ? Film
      : kind === "audio"
        ? Mic
        : kind === "image"
          ? ImageIcon
          : FileText;
  return (
    <>
      <Icon size={14} /> {label[kind] || "Attachment"}
    </>
  );
}
export function automation(setup: any, t?: Thread) {
  const a = setup.assistant;
  if (t?.mode === "human_only")
    return t.takeover_by ? "Staff takeover" : "Staff review";
  if (!a || a.deployment === "off" || !a.deployment) return "AI off";
  if (!setup.wa?.webhook_subscribed || setup.wa?.health_status !== "healthy")
    return "Offline";
  if (a.deployment === "test")
    return Date.parse(a.test_until) > Date.now()
      ? "Private test"
      : "Test ended";
  const state =
    a.resume_at && Date.parse(a.resume_at) < Date.now()
      ? "normal"
      : a.availability;
  if (state === "paused") return "AI paused";
  if (state === "closed") return "Closed";
  if (state === "normal" && a.weekly && Object.keys(a.weekly).length) {
    const parts = new Intl.DateTimeFormat("en-GB", {
      weekday: "short",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
      timeZone: a.draft?.timezone || setup.business.timezone || "UTC",
    }).formatToParts(new Date());
    const get = (key: string) => parts.find((p) => p.type === key)?.value || "";
    const slot =
      a.weekly[
        ["", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].indexOf(
          get("weekday"),
        )
      ];
    const stamp = get("hour") + ":" + get("minute");
    if (
      slot &&
      (slot === "off" || stamp < slot.slice(0, 5) || stamp >= slot.slice(-5))
    )
      return "AI paused";
  }
  if (
    state === "drafts" ||
    a.deployment === "copilot" ||
    t?.mode === "copilot" ||
    !setup.allowAutopilot
  )
    return "Manual replies";
  return state === "limited" ? "Enquiries only" : "Autopilot";
}
export function Slide({
  title,
  close,
  children,
}: {
  title: string;
  close: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = ref.current!;
    el.showModal();
    return () => el.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className="sideSheet"
      onCancel={close}
      aria-label={title}
      onClick={(e) => {
        if (
          e.target === ref.current &&
          e.clientX < ref.current.getBoundingClientRect().left
        )
          close();
      }}
    >
      <div className="paneHead">
        <h2>{title}</h2>
        <button className="square" aria-label="Close" onClick={close}>
          <X />
        </button>
      </div>
      <div className="sheetBody">{children}</div>
    </dialog>
  );
}

function Media({
  message: m,
  tenantId,
}: {
  message: Message;
  tenantId: string;
}) {
  const [src, set] = useState(""),
    [err, error] = useState(false),
    [zoom, open] = useState(false);
  const el = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const controller = new AbortController();
    let url = "";
    async function load() {
      try {
        const { data } = await dashboardSession();
        if (!data.session) throw Error();
        const res = await fetch(
          "/api/inbox/media?" + new URLSearchParams({ tenantId, id: m.id }),
          {
            headers: { Authorization: "Bearer " + data.session.access_token },
            signal: controller.signal,
          },
        );
        if (!res.ok) throw Error();
        const blob = await res.blob();
        if (controller.signal.aborted) return;
        url = URL.createObjectURL(blob);
        set(url);
      } catch {
        if (!controller.signal.aborted) error(true);
      }
    }
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) {
        observer.disconnect();
        void load();
      }
    });
    observer.observe(el.current!);
    return () => {
      observer.disconnect();
      controller.abort();
      if (url) URL.revokeObjectURL(url);
    };
  }, [m.id, tenantId]);
  return (
    <div ref={el} className="attachment">
      {!src ? (
        err ? (
          "Media unavailable"
        ) : (
          "Loading attachment…"
        )
      ) : m.message_type === "video" ? (
        <video controls src={src} playsInline />
      ) : m.message_type === "audio" ? (
        <audio controls src={src} />
      ) : m.message_type === "document" ? (
        <a href={src} download={m.filename || "Document.pdf"}>
          <Download size={16} /> {m.filename || "Download PDF"}
        </a>
      ) : (
        <>
          <button onClick={() => open(true)}>
            <img src={src} alt="WhatsApp photo" />
          </button>
          {zoom && (
            <Slide title="Photo" close={() => open(false)}>
              <img src={src} alt="WhatsApp photo" />
              <a href={src} download="photo">
                Download photo
              </a>
            </Slide>
          )}
        </>
      )}
    </div>
  );
}
const filters = [
  "All",
  "Unread",
  "Needs reply",
  "Approvals",
  "Staff review",
  "Takeover",
];
export function Inbox({
  setup,
  tenantId,
  reading,
  read,
}: {
  setup: any;
  tenantId: string;
  reading: boolean;
  read: (v: boolean) => void;
}) {
  const [data, set] = useState<Snapshot>({ conversations: [], messages: [] });
  const [id, choose] = useState(() =>
      typeof window === "undefined"
        ? ""
        : new URLSearchParams(location.search).get("thread") || "",
    ),
    [search, find] = useState(""),
    [filter, select] = useState("All");
  const [busy, wait] = useState(true),
    [error, warn] = useState(""),
    [revision, reload] = useState(0);
  useEffect(() => {
    if (new URLSearchParams(location.search).has("thread")) read(true);
  }, []);
  const drafts = useRef(new Map<string, string>());
  const refresh = () => {
    reload((x) => x + 1);
    window.dispatchEvent(new Event("novera:review"));
  };
  useEffect(() => {
    const abort = new AbortController();
    let timer: number;
    async function load() {
      try {
        const { data } = await dashboardSession();
        if (!data.session) {
          location.replace("/login");
          return;
        }
        const res = await fetch(
          "/api/inbox?" + new URLSearchParams({ tenantId, conversationId: id }),
          {
            headers: { Authorization: "Bearer " + data.session.access_token },
            cache: "no-store",
            signal: abort.signal,
          },
        );
        if ([401, 403].includes(res.status)) {
          set({ conversations: [], messages: [] });
          location.replace("/workspaces?switch");
          return;
        }
        if (res.status === 404) {
          set({ conversations: [], messages: [] });
          read(false);
          warn(
            "This conversation is no longer accessible. Return to Customers to check assignments.",
          );
          choose("");
          return;
        }
        if (!res.ok) throw Error();
        const body: Snapshot = await res.json();
        if (abort.signal.aborted) return;
        set(body);
        warn("");
        if (!body.conversations.some((t) => t.id === id)) {
          if (reading) read(false);
          choose(body.conversations[0]?.id || "");
        }
      } catch {
        if (!abort.signal.aborted) warn("Inbox disconnected. Retrying…");
      } finally {
        if (!abort.signal.aborted) {
          wait(false);
          timer = window.setTimeout(load, 5000);
        }
      }
    }
    void load();
    return () => {
      abort.abort();
      clearTimeout(timer);
    };
  }, [tenantId, id, revision, reading]);
  const list = data.conversations.filter(
    (t) =>
      (nameOf(t) + " " + t.contacts?.wa_id + " " + t.last_message_preview)
        .toLowerCase()
        .includes(search.toLowerCase().trim()) &&
      (filter === "All" ||
        (filter === "Unread" && t.unread_count > 0) ||
        (filter === "Needs reply" && t.needs_response) ||
        (filter === "Approvals" && data.pending?.includes(t.id)) ||
        (filter === "Staff review" &&
          t.mode === "human_only" &&
          !t.takeover_by) ||
        (filter === "Takeover" && !!t.takeover_by)),
  );
  const active = data.conversations.find((t) => t.id === id);
  const messages = data.messages
    .filter((m) => m.conversation_id === id)
    .reverse();
  useEffect(() => {
    if (
      !reading ||
      !active?.unread_count ||
      !messages.length ||
      document.hidden
    )
      return;
    void api("workspace", {
      action: "readThread",
      tenantId,
      id,
      at: active.last_message_at,
      count: active.unread_count,
    }).catch(() => {});
  }, [
    reading,
    id,
    tenantId,
    active?.last_message_at,
    active?.unread_count,
    messages.length,
  ]);
  return (
    <section className="mailGrid">
      {error && (
        <div className="mailError" role="alert">
          {error}
        </div>
      )}
      <section className="roster">
        <div className="listHead">
          <h1>
            Inbox{" "}
            <small>
              {data.conversations.reduce((n, t) => n + t.unread_count, 0)}
            </small>
          </h1>
          <label>
            <Search size={17} />
            <input
              aria-label="Search conversations"
              placeholder="Search conversations"
              value={search}
              onChange={(e) => find(e.target.value)}
            />
          </label>
          <div>
            {filters.map((f) => (
              <button
                key={f}
                onClick={() => select(f)}
                aria-pressed={filter === f}
              >
                {f}
                {f === "Approvals" && !!data.pending?.length
                  ? " · " + data.pending.length
                  : ""}
              </button>
            ))}
          </div>
        </div>
        <div
          className="threads"
          onKeyDown={(e) => {
            if (e.key === "ArrowDown" || e.key === "ArrowUp") {
              e.preventDefault();
              const b = e.target as HTMLElement;
              (
                (e.key === "ArrowDown"
                  ? b.nextElementSibling
                  : b.previousElementSibling) as HTMLElement
              )?.focus();
            }
          }}
        >
          {list.map((t) => (
            <button
              key={t.id}
              aria-current={id === t.id ? "true" : undefined}
              onClick={() => {
                choose(t.id);
                read(true);
              }}
            >
              <Avatar thread={t} />
              <span className="threadCopy">
                <strong>{nameOf(t)}</strong>
                <span>{preview(t.last_message_preview)}</span>
                {t.mode === "human_only" && (
                  <small className={"nvTag " + (t.takeover_by ? "blue" : "")}>
                    {t.takeover_by
                      ? "Takeover"
                      : t.needs_response
                        ? "Needs reply"
                        : "Staff review"}
                  </small>
                )}
              </span>
              <span className="threadMeta">
                <time>{when(t.last_message_at)}</time>
                {t.unread_count > 0 ? (
                  <b>{t.unread_count}</b>
                ) : t.mode === "human_only" ? (
                  <UserRound size={14} />
                ) : null}
              </span>
            </button>
          ))}
          {!list.length && (
            <p className="quiet">
              {busy ? "Loading conversations…" : "No conversations here"}
            </p>
          )}
        </div>
      </section>
      {active ? (
        <ThreadView
          key={id}
          {...{ tenantId, setup, reading, read, refresh, drafts, messages }}
          thread={active}
          data={data}
        />
      ) : (
        <div className="blankChat">
          <MessageCircle />
          Select a conversation
        </div>
      )}
    </section>
  );
}
function ThreadView({
  thread: t,
  tenantId,
  setup,
  read,
  reading,
  refresh,
  drafts,
  messages,
  data,
}: {
  thread: Thread;
  tenantId: string;
  setup: any;
  reading: boolean;
  read: (v: boolean) => void;
  refresh: () => void;
  drafts: { current: Map<string, string> };
  messages: Message[];
  data: Snapshot | null;
}) {
  const id = t.id,
    c = t.contacts,
    latest = messages.at(-1);
  const [chosen, selectReview] = useState(() =>
    typeof window === "undefined"
      ? ""
      : new URLSearchParams(location.search).get("review") || "",
  );
  const all = (data?.reviews || []).filter((r) => r.conversation_id === id);
  const pending = all.filter((r) => r.state !== "resolved");
  const review =
    all.find((r) => r.id === chosen) ||
    pending.find((r) => r.assigned_to === setup.memberId) ||
    pending[0];
  // Reading a request is independent of replying to the conversation.
  const cannotReply = !!t.takeover_by && t.takeover_by !== setup.memberId;
  const [reply, write] = useState(drafts.current.get(id) || ""),
    [note, type] = useState("");
  const [panel, open] = useState(""),
    [info, update] = useState<any>(null),
    [error, warn] = useState("");
  const [busy, wait] = useState(false),
    [tab, setTab] = useState(() =>
      chosen && new URLSearchParams(location.search).get("thread") === id
        ? "Review"
        : "",
    ),
    [pinned, pin] = useState(false),
    [narrow, resize] = useState(() => matchMedia("(max-width:1100px)").matches),
    [linkedDraft, linkDraft] = useState<Review | null>(null),
    [jump, showJump] = useState(false);
  const [products, items] = useState<any[]>([]),
    [summary, describe] = useState(c?.ai_summary || "");
  useEffect(() => {
    describe(c?.ai_summary || "");
  }, [id, c?.ai_summary]);
  const [now, tick] = useState(Date.now()),
    [file, attach] = useState<File | null>(null);
  const scroll = useRef<HTMLDivElement>(null),
    bottom = useRef(true),
    input = useRef<HTMLTextAreaElement>(null);
  const minutes =
    Math.max(
      0,
      Math.ceil((Date.parse(t.service_window_expires_at) - now) / 60000),
    ) || 0;
  const connected =
    setup.wa?.health_status === "healthy" && setup.wa.webhook_subscribed;
  const replyReview = linkedDraft && !file ? pending.find(r =>
    r.id === linkedDraft.id && r.assigned_to === setup.memberId && r.revision === linkedDraft.revision
  ) : undefined;
  const staleLink = !!linkedDraft && !replyReview;
  const canSend = !staleLink && !!minutes && !!connected && !busy && !cannotReply;
  const [draftSource, source] = useState("");
  useEffect(() => {
    if (!reply) source("");
    else if (!draftSource && latest) source(latest.id);
  }, [reply, latest?.id]);
  const action = (action: string, params = {}) =>
    api("workspace", { action, tenantId, id, ...params });
  const draft = (s: string) => {
    if (!s) linkDraft(null);
    write(s);
    drafts.current.set(id, s);
  };
  const close = () => open("");
  const human = t.mode === "human_only";
  async function task(fn: () => Promise<void>) {
    if (busy) return;
    wait(true);
    warn("");
    try {
      await fn();
    } catch (e) {
      warn(issue(e));
    } finally {
      wait(false);
    }
  }
  useEffect(() => {
    const timer = setInterval(() => tick(Date.now()), 15000);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    let cancelled = false;
    void action("threadInfo")
      .then((r) => {
        if (!cancelled) update(r);
      })
      .catch(() => {
        if (!cancelled) warn("Customer details unavailable.");
      });
    return () => {
      cancelled = true;
    };
  }, [id, tenantId]);
  useEffect(() => {
    const el = input.current;
    if (el) {
      el.style.height = "auto";
      el.style.height = Math.min(135, el.scrollHeight) + "px";
    }
  }, [reply]);
  function goEnd() {
    const el = scroll.current;
    if (el) el.scrollTop = el.scrollHeight;
    bottom.current = true;
    showJump(false);
  }
  useEffect(() => {
    if (bottom.current) goEnd();
    else showJump(true);
  }, [latest?.id, reading]);
  useEffect(() => {
    const row = scroll.current?.querySelector<HTMLElement>(
      "[data-trigger=true]",
    );
    if (
      !chosen ||
      !row ||
      !review?.source_id ||
      latest?.id === review.source_id
    )
      return;
    bottom.current = false;
    row.scrollIntoView({ block: "center" });
    showJump(true);
  }, [review?.source_id, reading]);
  useEffect(() => {
    const el = scroll.current?.firstElementChild;
    if (!el) return;
    const observer = new ResizeObserver(() => {
      if (bottom.current) goEnd();
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  const linked = (data?.requests || []).filter((x) => x.conversation_id === id);
  const docs =
    tab === "History"
      ? linked
      : linked.filter((x) => x.id === review?.proposal_id);
  const takeover = t.takeover_by,
    own = takeover === setup.memberId,
    manager = setup.supervisor || setup.owner;
  const temporary = human && !takeover;
  const hold = data?.hold;
  const holdReason = hold === "opt_out" ? "Customer opted out. Automatic replies are off."
    : hold === "sending" ? "Waiting for message delivery confirmation."
    : hold === "human_required" ? "Handle the human request, verification or delivery issue first."
    : "";
  const autoReason = holdReason ||
    (!setup.allowAutopilot || setup.assistant?.deployment !== "autopilot" || setup.assistant?.availability === "paused"
      ? "Enable an approved, active assistant in Settings."
      : !manager && !own && t.assigned_member_id !== setup.memberId
        ? "Only the representative, takeover holder or a manager can hand back this chat."
        : "");
  const left = t.resume_at
    ? Math.ceil((Date.parse(t.resume_at) - now) / 60000)
    : 0;
  const priorCount = useRef(pending.length);
  useEffect(() => {
    if (priorCount.current && !pending.length && !pinned && tab === "Review")
      setTab("");
    priorCount.current = pending.length;
  }, [pending.length, tab, pinned]);
  useEffect(() => {
    const small = matchMedia("(max-width:1100px)");
    const sync = () => resize(small.matches);
    small.addEventListener("change", sync);
    return () => small.removeEventListener("change", sync);
  }, []);
  function mode(value: string) {
    if (value === "autopilot" && t.needs_response &&
        !confirm("Mark the current message handled and let AI reply from the next message? No reply will be sent now. Business requests stay open.")) return;
    void task(async () => {
      await action("control", { value, version: t.control_version, seenId: latest?.id ?? null, handled: !!t.needs_response });
      close();
      refresh();
    });
  }
  function send() {
    if (!canSend || (!reply.trim() && !file)) return;
    if (
      draftSource &&
      latest?.id !== draftSource &&
      !confirm("New messages arrived. Send this draft anyway?")
    )
      return;
    void task(async () => {
      if (file) {
        const form = new FormData();
        form.set("file", file);
        form.set("body", reply.trim());
        form.set("tenantId", tenantId);
        form.set("conversationId", id);
        if (latest) form.set("seenId", latest.id);
        if (replyReview) {
          form.set("reviewId", replyReview.id);
          form.set("revision", String(replyReview.revision));
        }
        const { data } = await dashboardSession();
        const res = await fetch("/api/inbox/reply", {
          method: "POST",
          body: form,
          headers: { Authorization: "Bearer " + data.session?.access_token },
        });
        if (!res.ok)
          throw Error((await res.json()).error || "Could not send file.");
      } else
        await api("inbox/reply", {
          tenantId,
          conversationId: id,
          reviewId: replyReview?.id,
          revision: replyReview?.revision,
          seenId: latest?.id,
          completeDecision: replyReview?.kind === "discount",
          body: reply.trim(),
        });
      draft("");
      linkDraft(null);
      attach(null);
      bottom.current = true;
      refresh();
    });
  }
  const notes = info?.notes || [];
  const media = messages.filter((m) => m.media || m.latitude != null);
  const details = (
    <div className="profileBody">
      <div className="profileIntro">
        <Avatar thread={t} />
        <strong>{nameOf(t)}</strong>
        {c && (
          <button
            onClick={() =>
              void task(async () => {
                await navigator.clipboard.writeText("+" + c.wa_id);
                warn("Number copied");
              })
            }
          >
            {c.full_name !== c.wa_id ? "+" + c.wa_id : "Copy number"}
            <Copy size={13} />
          </button>
        )}
      </div>
      <button className="link" onClick={() => open("New request")}>
        + Request or follow-up
      </button>
      {setup.local && (
        <a className="link" href={"/app/operations?thread=" + id}>
          Create a quotation
        </a>
      )}
      <dl>
        <dt>Lead stage</dt>
        <dd>
          <select
            aria-label="Lead stage"
            disabled={busy}
            value={t.lead_stage}
            onChange={(e) => {
              const value = e.target.value;
              void task(async () => {
                await action("stage", { value });
                refresh();
              });
            }}
          >
            {[
              "new",
              "engaged",
              "qualified",
              "proposal",
              "booked",
              "won",
              "lost",
            ].map((x) => (
              <option key={x} value={x}>
                {x}
              </option>
            ))}
          </select>
        </dd>
        <dt>Assigned to</dt>
        <dd>{info?.agent || "Unassigned"}</dd>
        {c?.created_at && (
          <>
            <dt>Customer since</dt>
            <dd>{day(c.created_at)}</dd>
          </>
        )}
        {c?.email && (
          <>
            <dt>Email</dt>
            <dd>{c.email}</dd>
          </>
        )}
        {!!c?.tags?.length && (
          <>
            <dt>Tags</dt>
            <dd>{c.tags.join(", ")}</dd>
          </>
        )}
      </dl>
      <div className="recap">
        <strong>
          <Sparkles size={15} /> Conversation summary
        </strong>
        <p>{summary || "Review the last 12 text messages at a glance."}</p>
        <button
          disabled={busy}
          onClick={() =>
            void task(async () => {
              describe((await action("summary")).text);
            })
          }
        >
          {summary ? "Refresh summary" : "Generate summary"}
        </button>
      </div>
      <button className="detailRow" onClick={() => open("Staff notes")}>
        <NotebookPen /> Staff notes <span>{notes.length}</span>
        <ChevronRight />
      </button>
      <button className="detailRow" onClick={() => open("Shared media")}>
        <ImageIcon /> Shared media <span>{media.length}</span>
        <ChevronRight />
      </button>
      <details>
        <summary>Bookings · {info?.bookings.length || 0}</summary>
        {info?.bookings.map((b: any) => (
          <p key={b.id}>
            {day(b.starts_at)} · {time(b.starts_at)} · {b.status}
          </p>
        ))}
      </details>
      <details>
        <summary>
          Orders · {messages.filter((m) => m.message_type === "order").length}
        </summary>
        {messages
          .filter((m) => m.message_type === "order")
          .map((m) => (
            <p key={m.id}>
              {day(m.created_at)} · {m.body}
            </p>
          ))}
      </details>
      <details>
        <summary>Activity</summary>
        {data?.toolActivity?.map((job) => (
          <p key={job.id}>
            {job.job_type} · {job.status} · {when(job.updated_at)}
          </p>
        ))}
        {!data?.toolActivity?.length && <p>No recent activity.</p>}
      </details>
    </div>
  );
  const activeQuote = linked.find(
    (x) =>
      x.state === "approved" &&
      x.proposal.kind === "quote" &&
      x.proposal.total &&
      x.proposal.currency,
  );
  const [offer, setOffer] = useState("");
  useEffect(() => {
    setOffer("");
  }, [review?.id, activeQuote?.id]);
  const price = activeQuote?.proposal.total || 0;
  const reduced = Math.round(Number(offer) * 100);
  const currency = activeQuote?.proposal.currency || "INR";
  const money = (n: number) =>
    currency +
    " " +
    (n / 100).toLocaleString("en-IN", { maximumFractionDigits: 2 });
  const validOffer =
    !!activeQuote &&
    reduced > 0 &&
    reduced < price &&
    Number.isSafeInteger(reduced);
  const handoffReply = async () => {
    if (
      !activeQuote ||
      !validOffer ||
      !review ||
      !canSend ||
      !setup.owner ||
      review.decision ||
      reply ||
      file
    )
      return;
    const note =
      "Revised price " +
      money(reduced) +
      " · Quote " +
      activeQuote.id.slice(0, 8);
    const body =
      "Revised quotation\n" +
      activeQuote.proposal.name +
      "\nOriginal price · " +
      money(price) +
      "\nDiscount · " +
      money(price - reduced) +
      "\nSubtotal · " +
      money(reduced) +
      "\nExcludes any additional taxes and fees. Subject to availability.\nReference " +
      activeQuote.id.slice(0, 8) +
      " / " +
      review.id.slice(0, 8);
    if (!confirm("Approve and send this revised quotation?\n\n" + body)) return;
    await task(async () => {
      await api("reviews", {
        tenantId,
        action: "discount_decision",
        thread: id,
        request: review.id,
        revision: review.revision,
        decision: "approved",
        note,
      });
      try {
        await api("inbox/reply", {
          tenantId,
          conversationId: id,
          reviewId: review.id,
          revision: review.revision + 1,
          seenId: latest?.id,
          body,
          completeDecision: true,
        });
        setOffer("");
        bottom.current = true;
      } catch {
        throw Error(
          "Decision saved. Delivery is unconfirmed. Check the conversation before retrying.",
        );
      } finally {
        refresh();
      }
    });
  };
  const workspace = (
    <div className="nvWorkspace">
      <header>
        {["Review", "Customer", "History"].map((k) => (
          <button key={k} aria-pressed={k === tab} onClick={() => setTab(k)}>
            {k}
            {k === "Review" && pending.length ? " " + pending.length : ""}
          </button>
        ))}
        {!narrow && (
          <>
            <button
              aria-label="Pin panel"
              aria-pressed={pinned}
              onClick={() => pin(!pinned)}
            >
              <Pin size={15} />
            </button>
            <button aria-label="Close panel" onClick={() => setTab("")}>
              <X size={16} />
            </button>
          </>
        )}
      </header>
      {tab === "Review" && !review && (
        <div className="nvEmpty">
          <ClipboardCheck />
          <p>No open requests</p>
          <button className="link" onClick={() => open("New request")}>
            Add a request
          </button>
        </div>
      )}
      {tab === "Customer" && details}
      {tab === "Review" && review && review.state !== "resolved" && (
        <div className="nvContext">
          <span>
            <ClipboardCheck size={15} />{" "}
            {review.kind === "discount"
              ? "Price negotiation"
              : "Request details"}
          </span>
          {review.kind === "discount" && activeQuote ? (
            <>
              <strong>{activeQuote.proposal.name}</strong>
              <small>
                Latest approved quotation · {activeQuote.id.slice(0, 8)}
              </small>
              <b>{money(price)}</b>
              {setup.owner &&
                !review.decision &&
                !review.proposal_id &&
                review.assigned_to === setup.memberId && (
                  <>
                    <label>
                      Revised total ({currency})
                      <input
                        type="number"
                        min="0.01"
                        max={(price - 1) / 100}
                        step="0.01"
                        value={offer}
                        onChange={(e) => setOffer(e.target.value)}
                        placeholder="Enter a lower price"
                      />
                    </label>
                    {offer && (
                      <small>
                        {validOffer
                          ? "Discount " +
                            money(price - reduced) +
                            " · " +
                            (((price - reduced) * 100) / price).toFixed(2) +
                            "%"
                          : "Choose a positive total below the current price."}
                      </small>
                    )}
                    <button
                      className="btn small"
                      disabled={!validOffer || !canSend || !!reply || !!file}
                      onClick={handoffReply}
                    >
                      Approve & send revised quote
                    </button>
                    {(reply || file) && (
                      <small>Finish or clear the current draft first.</small>
                    )}
                  </>
                )}
            </>
          ) : (
            <small>
              {review.kind === "discount"
                ? "No approved quotation linked. Confirm the product and price before offering a discount."
                : review.kind === "payment"
                  ? "Verify the amount and reference before confirming payment."
                  : review.kind === "return" || review.kind === "exchange"
                    ? "Check the purchase and return policy before responding."
                    : review.kind === "booking"
                      ? "Check the requested time and availability before confirming."
                      : review.kind === "delivery"
                        ? "Check tracking and confirm the next step with the customer."
                        : "Reply in the chat or assign the next step here."}
            </small>
          )}
        </div>
      )}
      {tab === "History" && (
        <>
          <h4>Activity</h4>
          {data?.activity?.map((e, i) => (
            <div className="nvEvent" key={i}>
              <b>{e.event.replaceAll("_", " ")}</b>
              <small>
                {e.actor_id
                  ? data.staff?.find((s) => s.id === e.actor_id)?.name || "Team"
                  : "System"}{" "}
                · {when(e.created_at)}
              </small>
            </div>
          ))}
          <h4>Requests</h4>
          {all.map((r) => (
            <button
              className="nvEvent"
              key={r.id}
              onClick={() => {
                selectReview(r.id);
                setTab("Review");
              }}
            >
              <b>
                {r.kind.replaceAll("_", " ")} · {r.state.replaceAll("_", " ")}
              </b>
              <small>
                {r.handler} · {when(r.created_at)}
              </small>
              {r.decision_maker && (
                <small>
                  {r.decision_state} by {r.decision_maker}
                </small>
              )}
            </button>
          ))}
          {!all.length && !docs.length && <p>No requests or documents yet.</p>}
        </>
      )}
      {tab === "Review" && (
        <ReviewPanel
          setup={setup}
          thread={id}
          all={all}
          staff={data?.staff || []}
          selected={review}
          select={selectReview}
          refresh={refresh}
          summary={summary}
          sourceVisible={
            !narrow &&
            messages.some((message) => message.id === review?.source_id)
          }
        />
      )}
      {tab !== "Customer" && !!docs.length && (
        <div className="nrRequests" key={id}>
          <h4>Documents & approvals</h4>
          {docs.map((row) => {
            const p = row.proposal;
            const doc = ["quote", "bill"].includes(p.kind)
              ? documentText(p)
              : "";
            return (
              <section key={row.id}>
                <strong>
                  {p.kind} · {row.state}
                </strong>
                <small>
                  {new Date(row.created_at).toLocaleString()} · Ref{" "}
                  {row.id.slice(0, 8)}
                </small>
                {doc ? (
                  <p style={{ whiteSpace: "pre-line" }}>{doc}</p>
                ) : (
                  <p>
                    {p.name}{" "}
                    {p.total
                      ? p.currency +
                        " " +
                        (p.total / 100).toLocaleString("en-IN")
                      : "Review the customer’s message before proceeding."}
                  </p>
                )}
                {row.state === "pending" && setup.owner && (
                  <>
                    <small>
                      Review only. This will not send a message, charge money or
                      confirm a booking.
                    </small>
                    <div className="actions">
                      {["approved", "declined"].map((d) => (
                        <button
                          key={d}
                          className={
                            "btn small " + (d === "declined" ? "secondary" : "")
                          }
                          disabled={busy}
                          onClick={async () => {
                            if (
                              !confirm(
                                (d === "approved" ? "Approve" : "Decline") +
                                  " this " +
                                  p.kind +
                                  " request?",
                              )
                            )
                              return;
                            wait(true);
                            try {
                              await action("decide", {
                                request: row.id,
                                decision: d,
                              });
                              refresh();
                            } catch (e) {
                              warn(issue(e));
                            } finally {
                              wait(false);
                            }
                          }}
                        >
                          {d === "approved" ? "Approve" : "Decline"}
                        </button>
                      ))}
                    </div>
                  </>
                )}
                {row.state === "approved" && doc && (
                  <button
                    className="link"
                    onClick={() => {
                      if (!reply || confirm("Replace the current draft?")) {
                        linkDraft(pending.find(r => r.proposal_id === row.id && r.kind === "quotation" && r.assigned_to === setup.memberId) || null);
                        draft(doc + "\nReference " + row.id.slice(0, 8));
                        if (narrow) setTab("");
                        input.current?.focus();
                      }
                    }}
                  >
                    Insert in reply
                  </button>
                )}
              </section>
            );
          })}
        </div>
      )}

      {tab === "Review" &&
        review?.kind === "discount" &&
        review.state !== "resolved" &&
        review.decision &&
        review.assigned_to === setup.memberId && (
          <button
            className="btn"
            onClick={() => {
              if (reply && !confirm("Replace this draft?")) return;
              draft(
                review.decision === "approved"
                  ? "Your discount was approved. " +
                      (review.decision_note?.match(
                        /^Revised price [^\n]+/,
                      )?.[0] || "")
                  : "We can offer the listed price only.",
              );
              linkDraft(review);
              if (narrow) setTab("");
              input.current?.focus();
            }}
          >
            Prepare decision reply
          </button>
        )}
      {error && !panel && <p role="alert">{error}</p>}
    </div>
  );
  return (
    <>
      <section className="conversation">
        <div className="chatHead">
          <button
            className="square backChats"
            aria-label="Back to inbox"
            onClick={() => read(false)}
          >
            <ArrowLeft />
          </button>
          <button className="chatName" onClick={() => setTab("Customer")}>
            <Avatar thread={t} />
            <span>
              <strong>{nameOf(t)}</strong>
              <small>
                {temporary && t.needs_response
                  ? "Reply needed"
                  : temporary && autoReason
                    ? "Handback paused"
                    : temporary && t.resume_at
                      ? left > 0
                        ? "Handback in " + left + " min"
                        : "Checking handback"
                      : takeover
                        ? own
                          ? "Handled by you"
                          : "Handled by " +
                            (data?.staff?.find((s) => s.id === takeover)
                              ?.name || "staff")
                        : "WhatsApp"}
              </small>
            </span>
          </button>
          <button
            className={"nvMode " + (takeover ? "blue" : human ? "amber" : "")}
            onClick={() => open("Conversation control")}
          >
            <i />
            {automation(setup, t)} ⌄
          </button>
          <button
            className="nvReview"
            aria-label="Open review"
            onClick={() => setTab(tab === "Review" ? "" : "Review")}
          >
            <ClipboardCheck size={17} />
            {pending.length || ""}
          </button>
          <button
            className="square noteIcon"
            aria-label={"Staff notes, " + notes.length}
            title="Staff notes"
            onClick={() => open("Staff notes")}
          >
            <NotebookPen />
            {notes.length > 0 && <b />}
          </button>
          <button
            className="square"
            aria-label="Customer details"
            title="Customer details"
            onClick={() => {
              setTab(tab === "Customer" ? "" : "Customer");
            }}
          >
            <PanelRight />
          </button>
        </div>
        <div
          ref={scroll}
          className="timeline"
          onScroll={(e) => {
            const el = e.currentTarget;
            bottom.current =
              el.scrollHeight - el.scrollTop - el.clientHeight < 75;
            if (bottom.current) showJump(false);
          }}
        >
          <div>
            {messages.map((m, i) => {
              const prev = messages[i - 1],
                other = m.sender_type === "customer",
                stamp = day(m.created_at);
              const split = !prev || stamp !== day(prev.created_at);
              const group =
                !split &&
                prev.sender_type === m.sender_type &&
                prev.source === m.source &&
                Date.parse(m.created_at) - Date.parse(prev.created_at) < 300000;
              return (
                <div
                  key={m.id}
                  data-trigger={review?.source_id === m.id || undefined}
                  className={other ? "incoming" : "outgoing"}
                >
                  {split && (
                    <div className="dateStamp">
                      <span>
                        {stamp === day(new Date().toISOString())
                          ? "Today"
                          : stamp}
                      </span>
                    </div>
                  )}
                  {!other && !group && (
                    <small className="sender">
                      {m.sender_type === "ai"
                        ? setup.local
                          ? "Local assistant"
                          : "Novera AI"
                        : setup.local && m.sender_type === "system"
                          ? "Business update"
                          : m.source === "mobile_app_echo"
                            ? "WhatsApp Business app"
                            : "Team"}
                    </small>
                  )}
                  <article className={"bubble " + (group ? "grouped" : "")}>
                    {m.media && <Media message={m} tenantId={tenantId} />}
                    {m.latitude != null && (
                      <a
                        href={
                          "https://maps.google.com/?q=" +
                          m.latitude +
                          "," +
                          m.longitude
                        }
                        target="_blank"
                        rel="noreferrer"
                      >
                        <MapPin size={15} /> View location
                      </a>
                    )}
                    {(!m.media || !/^\[\w+\]$/.test(m.body)) &&
                      (/^(Revised quotation|Quotation|Pro forma bill)\b/i.test(
                        m.body || "",
                      ) && !other ? (
                        <details className="nvDocument">
                          <summary>
                            <FileText size={18} /> {m.body.split("\n")[0]}
                            <strong>{m.body.split("\n")[1]}</strong>
                            <small>View document</small>
                          </summary>
                          <div>{m.body}</div>
                        </details>
                      ) : (
                        <div>{preview(m.body)}</div>
                      ))}
                    {!m.media &&
                      ["image", "audio", "video", "document"].includes(
                        m.message_type,
                      ) && <small>Preview unavailable</small>}
                    <time title={new Date(m.created_at).toLocaleString()}>
                      {m.is_test ? "Test · " : ""}
                      {time(m.created_at)}
                      {!other &&
                        m.source !== "mobile_app_echo" &&
                        (m.delivery_status === "failed" ? (
                          <b>Failed</b>
                        ) : m.delivery_status === "queued" ? (
                          <Clock3 size={13} />
                        ) : m.delivery_status === "sent" ? (
                          <Check size={14} />
                        ) : (
                          <CheckCheck
                            size={15}
                            className={
                              m.delivery_status === "read" ? "seen" : ""
                            }
                          />
                        ))}
                    </time>
                  </article>
                </div>
              );
            })}
            {!messages.length && <p className="quiet">Loading messages…</p>}
          </div>
        </div>
        {jump && (
          <button className="jump" onClick={goEnd}>
            Latest <ArrowDown size={15} />
          </button>
        )}
        {error && !panel && (
          <button className="alertLine" role="alert" onClick={() => warn("")}>
            {error} ×
          </button>
        )}
        <div className="composeArea">
          {linkedDraft && (
            <small>
              {staleLink ? "Check the changed request or remove the link to send a normal reply." :
                "Linked to " + linkedDraft.kind + " · Sending completes this request."}{" "}
              <button onClick={() => linkDraft(null)}>Remove link</button>
            </small>
          )}
          {cannotReply ? (
            <p className="rvError">
              Staff takeover active. Only the holder can reply.
            </p>
          ) : minutes > 0 && connected ? (
            <form
              className="messageBox"
              onSubmit={(e) => {
                e.preventDefault();
                send();
              }}
            >
              {file && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => attach(null)}
                >
                  {file.name} ×
                </button>
              )}
              <textarea
                ref={input}
                aria-label="WhatsApp reply"
                rows={1}
                placeholder="Write a reply…"
                maxLength={file ? 1024 : 4096}
                value={reply}
                disabled={busy}
                onChange={(e) => draft(e.target.value)}
                onKeyDown={(e) => {
                  if (
                    e.key === "Enter" &&
                    !e.shiftKey &&
                    !e.nativeEvent.isComposing &&
                    matchMedia("(pointer:fine)").matches
                  ) {
                    e.preventDefault();
                    send();
                  }
                }}
              />
              <div className="composeActions">
                <label className="square" title="Attach photo or PDF">
                  <Paperclip />
                  <input
                    type="file"
                    className="sr-only"
                    disabled={busy}
                    accept="image/jpeg,image/png,application/pdf"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      e.target.value = "";
                      if (!f) return;
                      if (f.size > 4000000 || reply.length > 1024) {
                        warn(
                          "Use a file under 4 MB and a caption up to 1,024 characters.",
                        );
                        return;
                      }
                      attach(f);
                    }}
                  />
                </label>
                <button
                  type="button"
                  className="square"
                  disabled={busy}
                  aria-label="Choose product"
                  title="Insert product details"
                  onClick={() =>
                    void task(async () => {
                      items(await action("pickProducts"));
                      open("Catalogue");
                    })
                  }
                >
                  <ShoppingBag />
                </button>
                <button
                  type="button"
                  className="square"
                  title="Draft with AI"
                  aria-label="Draft with AI"
                  disabled={
                    busy || latest?.sender_type !== "customer" || !!reply
                  }
                  onClick={() =>
                    void task(async () => {
                      const res = await action("assist", {
                        latest: latest?.id,
                      });
                      linkDraft(null);
                      draft(res.text);
                    })
                  }
                >
                  <Sparkles />
                </button>
                <span
                  className={
                    "windowTime " +
                    (minutes <= 60 ? "urgent" : minutes < 360 ? "soon" : "")
                  }
                  title={
                    "Reply window ends " +
                    new Date(t.service_window_expires_at).toLocaleString()
                  }
                >
                  <Clock3 size={13} />
                  {Math.floor(minutes / 60)}h {minutes % 60}m
                </span>
                <button
                  className="sendNow"
                  aria-label="Send reply"
                  disabled={!canSend || (!reply.trim() && !file)}
                >
                  <Send size={17} />
                </button>
              </div>
            </form>
          ) : (
            <div className="windowClosed">
              {connected ? "Reply window closed" : "WhatsApp disconnected"}{" "}
              {connected &&
                (setup.local ? (
                  <a href="/whatsapp-demo" target="_blank" rel="noopener">
                    Reopen with a customer message
                  </a>
                ) : (
                  <button onClick={() => open("Templates")}>
                    Use template
                  </button>
                ))}
            </div>
          )}
        </div>
      </section>
      {tab &&
        (narrow ? (
          <Slide title={nameOf(t)} close={() => setTab("")}>
            {workspace}
          </Slide>
        ) : (
          <aside className="nvDrawer" aria-label="Conversation workspace">
            {workspace}
          </aside>
        ))}
      {panel && (
        <Slide key={panel} title={panel} close={close}>
          {error && (
            <p role="alert" className="alertLine">
              {error}
            </p>
          )}
          {panel === "Conversation control" ? (
            <div className="nvControls">
              <p>Choose who replies to {nameOf(t)}.</p>
              {[
                [
                  "autopilot",
                  "Autopilot",
                  autoReason || "AI replies from the next message. Business requests stay with staff.",
                  !human || !!autoReason,
                ],
                [
                  "review",
                  "Staff review",
                  autoReason || "AI resumes after " + (data?.settings?.minutes || 15) +
                    " idle minutes once the customer is answered. Open business requests stay assigned.",
                  temporary || (!!takeover && !manager && !own),
                ],
                [
                  "takeover",
                  "Staff takeover",
                  !manager && !own && !data?.settings?.agents ? "An owner must allow staff takeovers." :
                  "Only the holder can reply. No automatic handback.",
                  own || (!manager && (!data?.settings?.agents || !!takeover)),
                ],
              ].map(([k, title, description, disabled]) => (
                <button
                  key={String(k)}
                  aria-current={(takeover ? "takeover" : human ? "review" : "autopilot") === k}
                  disabled={busy || !!disabled}
                  onClick={() => mode(String(k))}
                >
                  <b>{title}{(takeover ? "takeover" : human ? "review" : "autopilot") === k && <span>Current</span>}</b>
                  <small>{description}</small>
                </button>
              ))}
              {setup.owner && (
                <form
                  className="rvForm"
                  onSubmit={(e) => {
                    e.preventDefault();
                    const f = new FormData(e.currentTarget);
                    void task(async () => {
                      await action("control", {
                        value: "policy",
                        minutes: Number(f.get("minutes")),
                        agents: f.has("agents"),
                      });
                      close();
                      refresh();
                    });
                  }}
                >
                  <h3>Workspace defaults</h3>
                  <label>
                    Handback delay in minutes
                    <input
                      type="number"
                      name="minutes"
                      min="2"
                      max="1440"
                      required
                      defaultValue={data?.settings?.minutes || 15}
                    />
                  </label>
                  {setup.hasTeam && (
                    <label>
                      <input
                        type="checkbox"
                        name="agents"
                        defaultChecked={data?.settings?.agents}
                      />{" "}
                      Allow assigned agents to take over
                    </label>
                  )}
                  <button className="btn" disabled={busy}>
                    Save settings
                  </button>
                </form>
              )}
            </div>
          ) : panel === "Customer details" ? (
            details
          ) : panel === "Staff notes" ? (
            <div className="stack">
              <p>Private to your team. Never sent to the customer.</p>
              <form
                className="stack"
                onSubmit={(e) => {
                  e.preventDefault();
                  void task(async () => {
                    const res = await api("inbox/notes", {
                      tenantId,
                      conversationId: id,
                      content: note.trim(),
                    });
                    update({ ...info, notes: [res.note, ...notes] });
                    type("");
                  });
                }}
              >
                <textarea
                  aria-label="Private note"
                  placeholder="Add an internal note…"
                  maxLength={2000}
                  value={note}
                  onChange={(e) => type(e.target.value)}
                  disabled={busy}
                />
                <button
                  className="btn"
                  disabled={!info || !note.trim() || busy}
                >
                  Add note
                </button>
              </form>
              {notes.map((n: any) => (
                <div className="noteEntry" key={n.id}>
                  <small>
                    {day(n.created_at)} · {time(n.created_at)}
                  </small>
                  <p>{n.content}</p>
                </div>
              ))}
            </div>
          ) : panel === "Templates" ? (
            cannotReply ? (
              <p>Only the staff member holding this conversation can send.</p>
            ) : (
              <Templates
                tenantId={tenantId}
                id={id}
                latest={latest?.id}
              />
            )
          ) : panel === "New request" ? (
            <ReviewForm
              setup={setup}
              thread={id}
              staff={data?.staff || []}
              action="create"
              done={(rid) => {
                selectReview(rid || "");
                close();
                refresh();
              }}
            />
          ) : panel === "Shared media" ? (
            <div className="stack">
              {!media.length && (
                <p>No accessible media in the loaded messages.</p>
              )}
              {media.map((m) =>
                m.media ? (
                  <Media key={m.id} message={m} tenantId={tenantId} />
                ) : (
                  <a
                    key={m.id}
                    href={
                      "https://maps.google.com/?q=" +
                      m.latitude +
                      "," +
                      m.longitude
                    }
                    target="_blank"
                    rel="noreferrer"
                  >
                    Shared location
                  </a>
                ),
              )}
            </div>
          ) : (
            <div className="stack">
              <p>
                Choose a product to add its current price and link to your
                draft.
              </p>
              {!products.length && <p>No recently synced products in stock.</p>}
              {products.map((p) => (
                <button
                  className="detailRow"
                  key={p.id}
                  onClick={() => {
                    const text = [
                      reply,
                      p.name + " · " + p.currency + " " + p.price_amount,
                      /^https:\/\//i.test(p.product_url) ? p.product_url : "",
                    ]
                      .filter(Boolean)
                      .join("\n");
                    if (text.length > (file ? 1024 : 4096)) {
                      warn("Draft is too long.");
                      return;
                    }
                    linkDraft(null);
                    draft(text);
                    close();
                  }}
                >
                  {p.name} · {p.currency} {p.price_amount}
                </button>
              ))}
            </div>
          )}
        </Slide>
      )}
    </>
  );
}
