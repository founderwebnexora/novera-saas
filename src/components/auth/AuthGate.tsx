"use client";
import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  Check,
  ChevronLeft,
  ChevronRight,
  Building2,
  Store,
  Stethoscope,
  ShoppingBag,
  Utensils,
  BriefcaseBusiness,
  GraduationCap,
  Shapes,
} from "lucide-react";
import { recovery, supabase } from "../../lib/supabase";
import { Logo, Chat } from "../Site";
import { api, issue } from "../../lib/api";
import {
  industries,
  capabilities,
  profile,
  type Profile,
  scenario,
  validProfile,
} from "../../lib/business";
import { ClientDashboard } from "./ClientDashboard";
import { WhatsAppSetup } from "./WhatsAppSetup";
import { HQ } from "../HQ";
export type DashboardPage =
  | "inbox"
  | "catalogue"
  | "leads"
  | "team"
  | "bookings"
  | "analytics"
  | "settings";
const labels: Record<string, string> = {
  login: "Welcome back",
  signup: "Create your account",
  "forgot-password": "Find your account",
  "reset-password": "Choose a new password",
  verify: "Check your inbox",
  hq: "Staff sign in",
};
const signOut = async () => {
  await supabase?.auth.signOut();
  location.assign("/login");
};
function Credentials({ screen }: { screen: string }) {
  const [msg, set] = useState(""),
    [busy, wait] = useState(false);
  const signup = screen === "signup",
    reset = screen === "reset-password",
    forgot = screen === "forgot-password",
    staff = screen === "hq";
  const [account, showAccount] = useState<{
    email: string;
    factor?: string;
  } | null>();
  const [done, finish] = useState(false);
  useEffect(() => {
    if (!reset) return;
    if (!recovery) showAccount(null);
    else void recovery.ready.then(showAccount);
  }, [reset]);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!supabase) return set("Authentication is not configured.");
    wait(true);
    set("");
    const f = new FormData(e.currentTarget),
      email = String(f.get("email")).trim(),
      password = String(f.get("password"));
    try {
      if (reset) {
        if (!recovery || !account || done) return;
        if (password !== f.get("confirm"))
          return set("The passwords don’t match.");
        const { auth } = recovery;
        if (account.factor) {
          const check = await auth.mfa.challengeAndVerify({
            factorId: account.factor,
            code: String(f.get("code")),
          });
          if (check.error)
            return set("Check your authenticator code and try again.");
          showAccount({ email: account.email });
        }
        const change = await auth.updateUser({ password });
        if (change.error) throw change.error;
        finish(true);
        const logout = await auth.signOut({ scope: "global" });
        if (logout.error)
          set("Password saved. We couldn’t confirm sign-out on other devices.");
        return;
      }
      const result = signup
        ? await supabase.auth.signUp({
            email,
            password,
            options: {
              emailRedirectTo: location.origin + "/workspaces",
              data: { full_name: String(f.get("name")).trim() },
            },
          })
        : forgot
          ? await supabase.auth.resetPasswordForEmail(email, {
              redirectTo: location.origin + "/reset-password",
            })
          : await supabase.auth.signInWithPassword({ email, password });
      if (result.error) throw result.error;
      if (forgot) {
        finish(true);
        return;
      }
      if (signup && !("session" in result.data && result.data.session)) {
        location.assign("/verify");
        return;
      }
      location.assign(staff ? "/hq/overview" : "/workspaces");
    } catch (err) {
      set(issue(err));
    } finally {
      wait(false);
    }
  }
  return (
    <main className="identity">
      <aside>
        <Logo />
        <div>
          <div className="kicker">
            {staff ? "Novera HQ" : "Novera for business"}
          </div>
          <div className="display">
            {staff ? "One team." : "Your business,"}
            <br />
            <em>{staff ? "One workspace." : "always available."}</em>
          </div>
        </div>
        <Link href={staff ? "/login" : "/demo"}>
          {staff ? "Customer sign in" : "Explore a demo"} ↗
        </Link>
      </aside>
      <section>
        <form className="stack" onSubmit={submit}>
          <div className="mobileLogo">
            <Logo />
          </div>
          <h1>
            {done
              ? reset
                ? "Password saved"
                : "Check your inbox"
              : labels[screen]}
          </h1>
          {done ? (
            <p role="status">
              {reset
                ? "Sign in with your new password."
                : "If the email matches an account, use the latest recovery link in your inbox. Check spam too. Keep the link private."}
            </p>
          ) : reset && !account ? (
            account === undefined ? (
              <p>Checking your link…</p>
            ) : (
              <>
                <p role="alert">
                  This link is missing, expired or already used.
                </p>
                <Link className="btn" href="/forgot-password">
                  Request a new link
                </Link>
              </>
            )
          ) : screen === "verify" ? (
            <p>
              Follow the verification link in your email to access your
              workspace.
            </p>
          ) : (
            <>
              <p className="muted">
                {reset
                  ? "Choose a unique password for " + account?.email
                  : signup
                    ? "Start with your business. Connect WhatsApp when you’re ready."
                    : forgot
                      ? "Enter the email linked to your account."
                      : staff
                        ? "Access is by invitation only."
                        : "Access your Novera workspace."}
              </p>
              {signup && (
                <label>
                  Full name
                  <input
                    name="name"
                    required
                    autoComplete="name"
                    maxLength={100}
                  />
                </label>
              )}
              {!reset && (
                <label>
                  Email address
                  <input
                    type="email"
                    name="email"
                    required
                    autoComplete="email"
                    placeholder="you@company.com"
                  />
                </label>
              )}
              {!forgot && (
                <label>
                  {reset ? "New password" : "Password"}
                  <input
                    type="password"
                    name="password"
                    minLength={reset ? 12 : signup ? 8 : 1}
                    required
                    autoComplete={
                      signup || reset ? "new-password" : "current-password"
                    }
                    placeholder={
                      reset
                        ? "At least 12 characters"
                        : signup
                          ? "At least 8 characters"
                          : "Your password"
                    }
                  />
                </label>
              )}
              {reset && (
                <>
                  <label>
                    Confirm password
                    <input
                      type="password"
                      name="confirm"
                      autoComplete="new-password"
                      required
                      minLength={12}
                    />
                  </label>
                  {account?.factor && (
                    <label>
                      Authenticator code
                      <input
                        name="code"
                        autoComplete="one-time-code"
                        inputMode="numeric"
                        required
                        pattern="[0-9]{6}"
                      />
                    </label>
                  )}
                </>
              )}
              {!signup && !forgot && !reset && (
                <Link className="link" href="/forgot-password">
                  Forgot password?
                </Link>
              )}
              <button className="btn" disabled={busy}>
                {busy
                  ? "Please wait…"
                  : signup
                    ? "Create account"
                    : forgot
                      ? "Send recovery link"
                      : reset
                        ? "Save password"
                        : "Sign in"}
                <ArrowRight size={17} />
              </button>
            </>
          )}
          {msg && <p role="alert">{msg}</p>}
          {!staff && (
            <Link
              className="link"
              href={screen === "login" ? "/signup" : "/login"}
            >
              {screen === "login"
                ? "New to Novera? Create an account"
                : "Back to sign in"}
            </Link>
          )}
        </form>
      </section>
    </main>
  );
}
export function AuthGate({
  screen,
  page = "inbox",
  section,
}: {
  screen: string;
  page?: DashboardPage;
  section?: string;
}) {
  const [email, identify] = useState<string | null>(null),
    [members, list] = useState<any[]>([]),
    [state, load] = useState<any>(),
    [error, setError] = useState(""),
    [create, start] = useState(false),
    [connect, toggle] = useState(false),
    [pending, invites] = useState<any[]>([]);
  const [team, offers] = useState<any[]>([]);
  const router = useRouter();
  const publicPage = !!labels[screen] && screen !== "hq";
  useEffect(() => {
    if (publicPage) return;
    if (!supabase) {
      setError("Authentication is not configured.");
      return;
    }
    let active = true;
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === "SIGNED_OUT") {
        identify("");
        location.assign(screen === "hq" ? "/hq/login" : "/login");
      } else if (screen === "hq" && session && event !== "INITIAL_SESSION") {
        identify(session.user.email || "");
      }
    });
    async function init() {
      const { data } = await supabase!.auth.getSession();
      if (!active) return;
      if (!data.session) {
        if (screen === "hq") identify("");
        else router.replace("/login");
        return;
      }
      identify(data.session.user.email || "");
      if (screen === "hq") return;
      const r = await api("workspace", { action: "list" });
      if (!active) return;
      list(r.memberships);
      invites(r.pending);
      offers(r.invitations);
      if (
        r.invitations.length &&
        screen === "workspaces" &&
        !location.search.includes("new")
      ) {
        load({ select: true });
        return;
      }
      const requested = new URLSearchParams(location.search).get("workspace");
      const match =
        r.memberships.find(
          (m: any) =>
            m.tenant_id === (requested || sessionStorage.getItem("workspace")),
        ) || (r.memberships.length === 1 ? r.memberships[0] : null);
      if (
        !r.memberships.length ||
        new URLSearchParams(location.search).has("new")
      ) {
        start(true);
        return;
      }
      if (
        !match ||
        (screen === "workspaces" &&
          (r.memberships.length > 1 ||
            location.search.includes("switch") ||
            r.pending.length))
      ) {
        load({ select: true });
        return;
      }
      const tenantId = match.tenant_id;
      sessionStorage.setItem("workspace", tenantId);
      const setup = await api("workspace", { action: "load", tenantId });
      if (!active) return;
      if (screen === "workspaces") {
        router.replace(
          setup.assistant && !setup.assistant.finished
            ? "/onboarding"
            : "/app/inbox",
        );
        return;
      }
      load({ ...setup, tenantId, business: match.tenants });
    }
    init().catch((e) => setError(issue(e)));
    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, [screen, publicPage, router]);
  if (publicPage) return <Credentials key={screen} screen={screen} />;
  if (error)
    return (
      <main className="centered">
        <div className="sheet stack">
          <Logo />
          <p role="alert">{error}</p>
          <Link className="link" href="/workspaces?switch">
            Switch workspace
          </Link>
          <button onClick={signOut}>Sign out</button>
        </div>
      </main>
    );
  if (screen === "hq" && email !== null)
    return email ? (
      <HQ key={email} section={section || "overview"} email={email} />
    ) : (
      <Credentials screen="hq" />
    );
  if (create || state?.select)
    return (
      <div className="workspaceBg">
        <header className="wrap flexline">
          <Logo />
          <button className="link" onClick={signOut}>
            Sign out
          </button>
        </header>
        {create ? (
          <Wizard initialName={pending[0]?.company} />
        ) : (
          <main className="sheet stack chooser">
            <h1>Choose a workspace</h1>
            {team.map((i) => (
              <button
                className="choice"
                key={i.id}
                onClick={() =>
                  api("workspace", { action: "accept", id: i.id })
                    .then((r) =>
                      location.assign("/app/inbox?workspace=" + r.tenant),
                    )
                    .catch((e) => setError(issue(e)))
                }
              >
                Join {i.tenants.name} as {i.role} →
              </button>
            ))}
            {members.map((m) => (
              <Link
                key={m.tenant_id}
                className="choice flexline"
                href={"/app/inbox?workspace=" + m.tenant_id}
              >
                <Building2 />
                {m.tenants.name}
                <small>{m.supervisor ? "supervisor" : m.role}</small>
                <ChevronRight />
              </Link>
            ))}
            {pending.map((p) => (
              <p key={p.id}>
                Setup invitation for {p.company}. Create the workspace to
                continue.
              </p>
            ))}
            <button className="btn" onClick={() => start(true)}>
              Create a workspace
            </button>
          </main>
        )}
      </div>
    );
  if (!state || email === null)
    return (
      <main className="centered" role="status">
        Opening Novera…
      </main>
    );
  if (connect)
    return (
      <WhatsAppSetup
        tenantId={state.tenantId}
        email={email}
        page={page}
        onClose={() => location.reload()}
      />
    );
  if (
    (screen === "onboarding" ||
      (state.assistant && !state.assistant.finished)) &&
    state.manage
  )
    return (
      <div className="workspaceBg">
        <header className="wrap flexline">
          <Logo />
          <Link className="link" href="/workspaces?switch">
            My workspaces
          </Link>
        </header>
        <Wizard data={state} />
      </div>
    );
  return (
    <ClientDashboard
      key={state.tenantId}
      page={page}
      tenantId={state.tenantId}
      email={email}
      setup={state}
      onManageWhatsApp={() => toggle(true)}
    />
  );
}
const icons = [
  Store,
  Stethoscope,
  Utensils,
  ShoppingBag,
  BriefcaseBusiness,
  GraduationCap,
  Shapes,
];
const steps = [
  "Business",
  "Structure",
  "Goals",
  "Knowledge",
  "Assistant",
  "Review",
];
function Wizard({ data, initialName }: { data?: any; initialName?: string }) {
  const [a, save] = useState(data?.assistant),
    [v, change] = useState<Profile>(
      a?.draft || {
        ...profile(
          initialName || data?.business?.name,
          scenario(data?.business?.industry)[0],
        ),
        plan: initialName ? "assisted" : "self",
      },
    );
  const [step, go] = useState(a?.finished ? 0 : a?.step || 0),
    [busy, wait] = useState(false),
    [error, set] = useState("");
  const row = scenario(v.industry);
  function input(
    key: keyof Profile,
    label: string,
    area = false,
    required = false,
  ) {
    const props = {
      value: String(v[key] || ""),
      onChange: (e: any) => change({ ...v, [key]: e.target.value }),
      required,
      maxLength: key === "knowledge" ? 9000 : 800,
    };
    return (
      <label>
        {label}
        {area ? <textarea {...props} /> : <input {...props} />}
      </label>
    );
  }
  function choices(
    key: "structure" | "goals" | "languages" | "tone" | "plan" | "whatsapp",
    items: string[],
  ) {
    return (
      <div className="tiles">
        {items.map((s) => {
          const val = v[key],
            on = Array.isArray(val) ? val.includes(s) : val === s;
          return (
            <button
              type="button"
              key={s}
              className="choice"
              aria-pressed={on}
              onClick={() =>
                change({
                  ...v,
                  [key]: Array.isArray(val)
                    ? on
                      ? val.filter((x) => x !== s)
                      : [...val, s]
                    : s,
                })
              }
            >
              {s === "assisted"
                ? "Assisted Setup"
                : s === "self"
                  ? "Self-Service"
                  : s}{" "}
              {on && <Check size={16} />}
            </button>
          );
        })}
      </div>
    );
  }
  async function next(e: FormEvent) {
    e.preventDefault();
    wait(true);
    set("");
    try {
      if (!data) {
        const result = await api("workspace", { action: "create", profile: v });
        location.assign("/onboarding?workspace=" + result.id);
        return;
      }
      if (step === 1 && !v.structure)
        throw Error("Select the option that describes your business.");
      if (step === 2 && !v.goals.length)
        throw Error("Choose at least one goal.");
      if (step === 4 && !validProfile(v))
        throw Error(
          "Select a language and complete your business information.",
        );
      const result = await api("workspace", {
        action: "save",
        profile: v,
        revision: a?.revision,
        step: step === 5 ? 5 : Math.min(4, step + 1),
        tenantId: data.tenantId,
      });
      save(result.assistant);
      if (step === 5) location.assign("/app/settings");
      else {
        go(step + 1);
        window.scrollTo(0, 0);
      }
    } catch (e) {
      set(issue(e));
    } finally {
      wait(false);
    }
  }
  return (
    <main className="wizard">
      <aside>
        {steps.map((label, i) => (
          <button
            key={label}
            disabled={i >= step}
            onClick={() => go(i)}
            aria-current={step === i ? "step" : undefined}
          >
            <small>{step > i ? "✓" : "0" + (i + 1)}</small>
            {label}
          </button>
        ))}
      </aside>
      <form onSubmit={next} className="sheet stack" key={step}>
        <div className="kicker">
          Step {step + 1} of 6 · {steps[step]}
        </div>
        <h1>
          {
            [
              "What kind of business do you run?",
              "How do you work?",
              "Where would you like help?",
              "What should customers know?",
              "How should your assistant reply?",
              "Ready to review?",
            ][step]
          }
        </h1>
        {step === 0 && (
          <>
            <div className="tiles">
              {industries.map(([name], i) => {
                const Icon = icons[i];
                return (
                  <button
                    className="choice"
                    type="button"
                    key={name}
                    aria-pressed={v.industry === name}
                    onClick={() =>
                      change({ ...v, industry: name, structure: "" })
                    }
                  >
                    <Icon size={20} />
                    {name}
                  </button>
                );
              })}
            </div>
            {input("name", "Business name", false, true)}
            <strong>How would you like to start?</strong>
            {choices("plan", ["self", "assisted"])}
            <p className="muted">
              {v.plan === "self"
                ? "Set up independently and preview your replies."
                : "A specialist will guide your connection and setup."}{" "}
              No payment is taken here.
            </p>
          </>
        )}
        {step === 1 && (
          <>
            <b>{v.industry} structure</b>
            {choices("structure", row[2].split("|"))}
            <b>What do you use today?</b>
            {choices("whatsapp", [
              "Personal WhatsApp",
              "WhatsApp Business app",
              "Cloud API",
              "New number",
              "Unsure",
            ])}
            {input("phone", "Business phone with country code")}
            {input("website", "Website")}
          </>
        )}
        {step === 2 && (
          <>
            {choices("goals", capabilities)}
            {input("questions", "What should we ask a new customer?", true)}
            <p className="muted">
              Orders and appointments are requests until a person confirms them.
            </p>
          </>
        )}
        {step === 3 && (
          <>
            {input("knowledge", row[3], true, true)}
            {input("address", "Locations or service area")}
            {input("hours", "Business hours and breaks", false, true)}
            {input("timezone", "Time zone")}
            {input("holidays", "Closures and holidays")}
            <small>
              Include only public schedules and names you want the assistant to
              share. Leave out private contact details and patient information.
            </small>
            {input(
              "staff",
              v.industry === "Clinic"
                ? v.structure === "Single doctor"
                  ? "Doctor, specialty and consultation times"
                  : "List each doctor, specialty, location and schedule"
                : "Staff, locations and availability",
              true,
            )}
          </>
        )}
        {step === 4 && (
          <>
            <b>Languages</b>
            {choices("languages", ["English", "Hindi", "Telugu"])}
            <b>Tone</b>
            {choices("tone", ["Warm and concise", "Professional", "Casual"])}
            <p className="muted">
              Novera answers directly. A first greeting uses the business’s
              local time.
            </p>
            {input("handoff", "When should staff take over?", true, true)}
          </>
        )}
        {step === 5 && (
          <>
            <p>
              {v.name} · {v.structure} · {v.languages.join(", ")}
            </p>
            <p>{v.knowledge}</p>
            <p>
              {v.hours} · {v.timezone}
            </p>
            <p>{v.goals.join(" · ")}</p>
            {v.plan === "self" ? (
              <Chat
                industry={v.industry}
                name={v.name}
                onAsk={async (question) =>
                  (
                    await api("workspace", {
                      action: "preview",
                      tenantId: data.tenantId,
                      question,
                      revision: a.revision,
                    })
                  ).reply
                }
              />
            ) : (
              <p>
                Your specialist can help with Meta setup. Test your agent in
                Settings.
              </p>
            )}
            <p className="muted">
              You can connect WhatsApp in Settings. Only the owner can enable
              live replies.
            </p>
          </>
        )}
        {a?.finished && (
          <small>
            Saving changes pauses assistance until the owner reactivates
            Autopilot.
          </small>
        )}
        {error && <p role="alert">{error}</p>}
        <div className="flexline">
          {step > 0 && (
            <button type="button" className="link" onClick={() => go(step - 1)}>
              ← Back
            </button>
          )}
          <button disabled={busy} className="btn">
            {busy
              ? "Saving…"
              : step === 5
                ? "Open workspace"
                : "Save and continue"}
            <ArrowRight size={16} />
          </button>
        </div>
      </form>
    </main>
  );
}
