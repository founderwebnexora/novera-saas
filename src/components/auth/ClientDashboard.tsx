"use client";

import { Customers, TeamPage, useReviews } from "./Reviews";
import { Availability } from "./Availability";
import { Inbox, Slide, automation } from "./Inbox";
import { Logo, ThemeSwitch } from "../Site";
import { Settings, Calendar, Analytics, ServiceList } from "./Modules";
import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import Link from "next/link";
import * as XLSX from "xlsx";
import {
  BarChart3,
  BookOpen,
  CalendarDays,
  PanelLeft,
  ChevronsUpDown,
  ChevronLeft,
  ChevronRight,
  LogOut,
  ChevronDown,
  MessageSquareText,
  Settings2,
  UsersRound,
  ContactRound,
} from "lucide-react";
import { supabase } from "../../lib/supabase";
import type { DashboardPage } from "./AuthGate";

const defaults: Array<{
  id: DashboardPage;
  label: string;
  href: string;
  icon: typeof MessageSquareText;
}> = [
  { id: "inbox", label: "Inbox", href: "/inbox", icon: MessageSquareText },
  { id: "leads", label: "Customers", href: "/customers", icon: ContactRound },
  { id: "catalogue", label: "Catalogue", href: "/catalogue", icon: BookOpen },
  { id: "bookings", label: "Bookings", href: "/bookings", icon: CalendarDays },
  { id: "team", label: "Team", href: "/team", icon: UsersRound },
  { id: "analytics", label: "Analytics", href: "/analytics", icon: BarChart3 },
  { id: "settings", label: "Settings", href: "/settings", icon: Settings2 },
];

export function ClientDashboard({
  email,
  tenantId,
  page,
  onManageWhatsApp,
  setup,
}: {
  setup: any;
  email: string;
  tenantId: string;
  page: DashboardPage;
  onManageWhatsApp: () => void;
}) {
  const NAV = defaults
    .filter(
      ({ id }) =>
        (id !== "team" || setup.hasTeam) &&
        (!["bookings", "analytics"].includes(id) || setup.supervisor),
    )
    .map((item) => {
      const specialty: Record<string, string[]> = {
        Clinic: ["Patients", "Services", "Appointments"],
        Restaurant: ["Customers", "Menu", "Reservations"],
        Services: ["Leads", "Services", "Consultations"],
        Education: ["Students", "Courses", "Sessions"],
      };
      const labels = specialty[setup.business.industry] || [
        "Customers",
        "Catalogue",
        "Bookings",
      ];
      return {
        ...item,
        href: "/app/" + (item.id === "leads" ? "customers" : item.id),
        label:
          (
            {
              leads: "Customers",
              catalogue: labels[1],
              bookings: labels[2],
            } as Record<string, string>
          )[item.id] || item.label,
      };
    });
  const title = NAV.find((x) => x.id === page)?.label || "Inbox";
  const [wide, expand] = useState(false);
  const [drawer, show] = useState("");
  const [reading, read] = useState(false);
  const [assistant, setAssistant] = useState(setup.assistant);
  const currentSetup = { ...setup, assistant };
  useEffect(() => expand(localStorage.getItem("novera.nav") !== "compact"), []);
  const connected =
    setup.wa?.webhook_subscribed && setup.wa?.health_status === "healthy";
  const status = automation(currentSetup);
  useEffect(() => {
    const viewport = window.visualViewport;
    if (!reading || !viewport) return;
    const fit = () =>
      document.documentElement.style.setProperty(
        "--chatHeight",
        viewport.height + "px",
      );
    fit();
    viewport.addEventListener("resize", fit);
    return () => {
      viewport.removeEventListener("resize", fit);
      document.documentElement.style.removeProperty("--chatHeight");
    };
  }, [reading]);
  const { badge, notice } = useReviews(tenantId);
  const links = NAV.map(({ icon: Icon, id, href, label }) => (
    <Link
      key={id}
      href={href}
      title={label}
      aria-label={label}
      aria-current={id === page ? "page" : undefined}
    >
      <Icon size={19} />
      <span>{label}</span>
      {id === "leads" && badge}
    </Link>
  ));
  return (
    <div
      className={
        "client desk " +
        (wide ||page==="leads"? "expanded " : "") +
        (reading ? "inChat " : "") +
        (page === "inbox" ? "mail" : "")
      }
    >
      <div className="deskTop">
        <Logo href="/app/inbox" />
        <Link
          className="workspaceLink"
          href="/workspaces?switch"
          title="Switch workspace"
        >
          {setup.business.name}
          <ChevronsUpDown size={15} />
        </Link>
        <span className="grow" />
        {page !== "leads" && notice}
        <Link href="/app/settings" className="waLink">
          <i className={connected ? "lit" : ""} />
          {connected ? "WhatsApp connected" : "Connect WhatsApp"}
        </Link>
        <button className="agentBadge" onClick={() => show("Agent controls")}>
          <i className={status === "Autopilot" ? "lit" : ""} />
          {status === "Autopilot" &&
          !Object.keys(assistant?.weekly || {}).length
            ? "Active 24/7"
            : status}
          <ChevronDown size={14} />
        </button>
        <button
          className="initials"
          title={email}
          aria-label="Account and workspace"
          onClick={() => show("Account")}
        >
          {email[0]?.toUpperCase()}
        </button>
      </div>
      <div className="sideRail">
        <button
          className="square"
          aria-label={wide ? "Collapse navigation" : "Expand navigation"}
          aria-expanded={wide}
          onClick={() => {
            localStorage.setItem("novera.nav", wide ? "compact" : "wide");
            expand(!wide);
          }}
        >
          <PanelLeft size={19} />
        </button>
        <nav aria-label="Workspace">{links}</nav>
        <span className="grow" />
        <ThemeSwitch />
        <button
          className="square"
          aria-label="Sign out"
          title="Sign out"
          onClick={() => void supabase?.auth.signOut()}
        >
          <LogOut size={18} />
        </button>
      </div>
      <main className="deskBody">
        {page === "inbox" ? (
          <Inbox
            setup={currentSetup}
            tenantId={tenantId}
            reading={reading}
            read={read}
          />
        ) : (
          <section className="modulePage">
            {!["settings", "leads", "team"].includes(page) && <h1>{title}</h1>}
            {setup.legacy && <p role="status">Workspace update pending.</p>}
            {page === "leads" ? (
              <Customers setup={currentSetup} />
            ) : page === "team" ? (
              <TeamPage setup={currentSetup} />
            ) : !NAV.some((x) => x.id === page) ? (
              <p>Access restricted.</p>
            ) : page === "analytics" ? (
              <Analytics tenantId={tenantId} />
            ) : page === "settings" ? (
              <Settings
                setup={currentSetup}
                connect={onManageWhatsApp}
                onAssistant={setAssistant}
              />
            ) : page === "bookings" ? (
              <Calendar tenantId={tenantId} manage={setup.manage} />
            ) : page === "catalogue" &&
              ["Courses", "Services"].includes(title) ? (
              <ServiceList
                title={title}
                tenantId={tenantId}
                manage={setup.manage}
              />
            ) : (
              <WorkspaceModule
                page={page}
                tenantId={tenantId}
                title={title}
                onManageWhatsApp={onManageWhatsApp}
              />
            )}
          </section>
        )}
      </main>
      <nav className="phoneNav" aria-label="Workspace">
        {links}
      </nav>
      {drawer && (
        <Slide title={drawer} close={() => show("")}>
          {drawer === "Account" ? (
            <div className="stack">
              <b>{email}</b>
              <span>{setup.business.name}</span>
              <Link className="link" href="/workspaces?switch">
                Switch workspace
              </Link>
              <button
                className="link"
                onClick={() => void supabase?.auth.signOut()}
              >
                Sign out
              </button>
            </div>
          ) : (
            <div className="stack">
              <strong>
                {connected ? "WhatsApp connected" : "WhatsApp disconnected"} ·{" "}
                {status}
              </strong>
              {assistant?.deployment === "off" && (
                <p>
                  Automatic replies are off. The schedule only applies once AI
                  is enabled.
                  {currentSetup.manage &&
                    (currentSetup.allowAutopilot &&
                    assistant.draft?.industry !== "Clinic"
                      ? " Try a question in Assistant settings, then select Activate Autopilot."
                      : " Autopilot is unavailable here. See Assistant settings for details.")}
                </p>
              )}
              <Availability setup={currentSetup} />
              <Link
                className="link"
                href="/app/settings"
                onClick={() => show("")}
              >
                Assistant settings →
              </Link>
            </div>
          )}
        </Slide>
      )}
    </div>
  );
}

function WorkspaceModule({
  page,
  tenantId,
  title,
  onManageWhatsApp,
}: {
  title: string;
  page: Exclude<DashboardPage, "inbox">;
  tenantId: string;
  onManageWhatsApp: () => void;
}) {
  const [rows, setRows] = useState<any[]>([]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    async function load() {
      if (!supabase) return;
      setLoading(true);
      setError("");
      let query: PromiseLike<{ data: any; error: any }> | null = null;
      if (page === "catalogue")
        query = supabase
          .from("meta_catalog_cache")
          .select(
            "id,meta_product_id,retailer_id,name,description,category,currency,price_amount,availability,image_url,product_url,inventory,additional_image_urls,last_sync_status,last_sync_error,meta_synced_at,meta_catalog_id",
          )
          .eq("tenant_id", tenantId)
          .order("name")
          .limit(1000);

      if (query) {
        const { data, error: queryError } = await query;
        if (!active) return;
        if (queryError) setError(queryError.message);
        else setRows(data ?? []);
      }
      if (active) setLoading(false);
    }
    void load();
    return () => {
      active = false;
    };
  }, [page, tenantId]);

  return (
    <section>
      {loading ? (
        <Panel>Loading {title.toLowerCase()}…</Panel>
      ) : error ? (
        <Panel>
          <p role="alert" className="text-sm text-rose-700">
            Could not load this section: {error}
          </p>
        </Panel>
      ) : page === "catalogue" ? (
        <CatalogueModule rows={rows} tenantId={tenantId} />
      ) : null}
    </section>
  );
}

function Panel({ children }: { children: React.ReactNode }) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      {children}
    </div>
  );
}

type CatalogueItem = {
  id: string;
  meta_product_id: string | null;
  retailer_id: string;
  name: string;
  description: string;
  category: string;
  currency: string;
  price_amount: number;
  availability: string;
  image_url: string;
  product_url: string | null;
  inventory: number | null;
  additional_image_urls: string[];
  last_sync_status: string;
  last_sync_error: string | null;
  meta_synced_at: string;
  meta_catalog_id: string;
};
type CatalogueDraft = {
  retailerId: string;
  name: string;
  description: string;
  category: string;
  currency: string;
  priceAmount: string;
  availability: string;
  imageUrl: string;
  productUrl: string;
  inventory: string;
};
const EMPTY_CATALOGUE_DRAFT: CatalogueDraft = {
  retailerId: "",
  name: "",
  description: "",
  category: "",
  currency: "INR",
  priceAmount: "",
  availability: "in stock",
  imageUrl: "",
  productUrl: "",
  inventory: "",
};

function CatalogueModule({
  rows: initialRows,
  tenantId,
}: {
  rows: CatalogueItem[];
  tenantId: string;
}) {
  const [rows, setRows] = useState<CatalogueItem[]>(initialRows);
  const [catalogId, setCatalogId] = useState<string | null>(null);
  const [canManage, setCanManage] = useState(false);
  const [search, setSearch] = useState("");
  const [availability, setAvailability] = useState("all");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [catalogChoices, setCatalogChoices] = useState<
    Array<{ id: string; name: string }>
  >([]);
  const [selectedCatalog, setSelectedCatalog] = useState("");
  const [manualCatalogId, setManualCatalogId] = useState("");
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<CatalogueItem | null>(null);
  const [draft, setDraft] = useState<CatalogueDraft>(EMPTY_CATALOGUE_DRAFT);
  const [importRows, setImportRows] = useState<CatalogueDraft[]>([]);
  const [importFileName, setImportFileName] = useState("");
  const [importOpen, setImportOpen] = useState(false);

  useEffect(() => setRows(initialRows), [initialRows]);
  useEffect(() => {
    let stopped = false;
    async function loadCatalogLink() {
      if (!supabase) return;
      const { data } = await supabase.auth.getSession();
      if (!data.session) return;
      const response = await fetch(
        `/api/catalogue?tenantId=${encodeURIComponent(tenantId)}`,
        {
          headers: { Authorization: `Bearer ${data.session.access_token}` },
          cache: "no-store",
        },
      );
      const body = (await response.json()) as {
        catalogId?: string | null;
        canManage?: boolean;
        error?: string;
      };
      if (!stopped && response.ok) {
        setCatalogId(body.catalogId ?? null);
        setCanManage(body.canManage === true);
      } else if (!stopped)
        setError(body.error ?? "Could not read the Meta catalog connection.");
    }
    void loadCatalogLink();
    return () => {
      stopped = true;
    };
  }, [tenantId]);

  async function postAction(payload: Record<string, unknown>) {
    if (!supabase)
      throw new Error("Supabase authentication is not configured.");
    const { data } = await supabase.auth.getSession();
    if (!data.session) throw new Error("Your session expired. Sign in again.");
    const response = await fetch("/api/catalogue", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${data.session.access_token}`,
      },
      body: JSON.stringify({ ...payload, tenantId }),
    });
    const body = (await response.json()) as {
      error?: string;
      catalogs?: Array<{ id: string; name: string }>;
      catalogId?: string;
      synced?: number;
      skipped?: number;
      removed?: number;
      partial?: boolean;
      imported?: number;
      failed?: number;
      results?: Array<{ row: number; retailerId?: string; error?: string }>;
    };
    if (!response.ok) {
      if (body.catalogs) {
        setCatalogChoices(body.catalogs);
        setSelectedCatalog(body.catalogs[0]?.id ?? "");
      }
      throw new Error(body.error ?? "Meta catalog request failed.");
    }
    return body;
  }

  async function refreshRows() {
    if (!supabase) return;
    const loaded: CatalogueItem[] = [];
    for (let start = 0; start < 2000; start += 1000) {
      const { data, error: queryError } = await supabase
        .from("meta_catalog_cache")
        .select(
          "id,meta_product_id,retailer_id,name,description,category,currency,price_amount,availability,image_url,product_url,inventory,additional_image_urls,last_sync_status,last_sync_error,meta_synced_at,meta_catalog_id",
        )
        .eq("tenant_id", tenantId)
        .order("name")
        .range(start, start + 999);
      if (queryError)
        throw new Error(
          "Meta was updated, but Novera could not refresh the product list. Reload the page to retry.",
        );
      loaded.push(...((data ?? []) as CatalogueItem[]));
      if ((data?.length ?? 0) < 1000) break;
    }
    setRows(loaded);
  }

  async function findCatalog() {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const result = await postAction({ action: "discover_catalogs" });
      const options = result.catalogs ?? [];
      if (!options.length) {
        setCatalogChoices([]);
        setError(
          "No catalog is linked to this WhatsApp Messaging Account. Link one in Meta Commerce Manager, then try again.",
        );
      } else if (options.length === 1) {
        const selected = await postAction({
          action: "select_catalog",
          catalogId: options[0].id,
        });
        setCatalogId(selected.catalogId ?? options[0].id);
        setCatalogChoices([]);
        setNotice(`Connected ${options[0].name} to this workspace.`);
      } else {
        setCatalogChoices(options);
        setSelectedCatalog(options[0].id);
      }
    } catch (actionError) {
      setError(
        actionError instanceof Error
          ? actionError.message
          : "Could not find a Meta catalog.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function connectSelectedCatalog() {
    setBusy(true);
    setError("");
    try {
      const result = await postAction({
        action: "select_catalog",
        catalogId: selectedCatalog,
      });
      setCatalogId(result.catalogId ?? selectedCatalog);
      setCatalogChoices([]);
      setNotice(
        `Meta verified access to catalog ${result.catalogId ?? selectedCatalog}. Sync it to load the current products.`,
      );
    } catch (actionError) {
      setError(
        actionError instanceof Error
          ? actionError.message
          : "Could not connect this catalog.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function connectManualCatalog() {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const result = await postAction({
        action: "select_catalog",
        catalogId: manualCatalogId.trim(),
      });
      setCatalogId(result.catalogId ?? manualCatalogId.trim());
      setManualCatalogId("");
      setNotice(
        `Meta verified access and connected catalog ${result.catalogId ?? manualCatalogId.trim()}. Click Sync to load its products.`,
      );
    } catch (actionError) {
      setError(
        actionError instanceof Error
          ? actionError.message
          : "Could not connect this catalog.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function syncFromMeta() {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const result = await postAction({ action: "sync" });
      setCatalogId(result.catalogId ?? catalogId);
      await refreshRows();
      setNotice(
        `Synced ${result.synced ?? 0} products from Meta${result.removed ? `; removed ${result.removed} stale items` : ""}.${result.skipped ? ` Skipped ${result.skipped} incomplete items.` : ""}${result.partial ? " Meta returned more than the 2,000-item sync limit; this is a partial import." : ""}`,
      );
    } catch (actionError) {
      setError(
        actionError instanceof Error
          ? actionError.message
          : "Could not sync the Meta catalog.",
      );
    } finally {
      setBusy(false);
    }
  }

  function beginCreate() {
    setEditing(null);
    setFormOpen(true);
    setDraft(EMPTY_CATALOGUE_DRAFT);
    setError("");
    setNotice("");
  }
  function beginEdit(item: CatalogueItem) {
    setEditing(item);
    setFormOpen(true);
    setDraft({
      retailerId: item.retailer_id,
      name: item.name,
      description: item.description,
      category: item.category,
      currency: item.currency,
      priceAmount: String(item.price_amount),
      availability: item.availability,
      imageUrl: item.image_url,
      productUrl: item.product_url ?? "",
      inventory: item.inventory == null ? "" : String(item.inventory),
    });
    setError("");
    setNotice("");
  }

  async function saveProduct(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      await postAction({
        action: "save_product",
        product: {
          ...draft,
          inventory: draft.inventory === "" ? null : Number(draft.inventory),
          priceAmount: Number(draft.priceAmount),
        },
      });
      setEditing(null);
      setFormOpen(false);
      setDraft(EMPTY_CATALOGUE_DRAFT);
      await refreshRows();
      setNotice("Product saved to Meta and refreshed in Novera.");
    } catch (actionError) {
      setError(
        actionError instanceof Error
          ? actionError.message
          : "Could not save the Meta product.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function readProductFile(file?: File) {
    setError("");
    setNotice("");
    setImportRows([]);
    setImportFileName("");
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      setError("Choose a spreadsheet smaller than 5 MB.");
      return;
    }
    try {
      const workbook = XLSX.read(await file.arrayBuffer(), {
        type: "array",
        cellDates: false,
      });
      const firstSheet = workbook.Sheets[workbook.SheetNames[0]];
      if (!firstSheet) throw new Error("The file has no worksheet.");
      const values = XLSX.utils.sheet_to_json<Record<string, unknown>>(
        firstSheet,
        {
          defval: "",
          raw: false,
          blankrows: false,
        },
      );
      if (!values.length) throw new Error("The first worksheet is empty.");
      if (values.length > 100)
        throw new Error(
          "This import has more than 100 product rows. Split it into smaller files.",
        );
      const key = (value: string) =>
        value
          .toLowerCase()
          .trim()
          .replace(/[^a-z0-9]+/g, "");
      const aliases: Record<string, string[]> = {
        retailerId: ["retailerid", "sku", "id", "itemid"],
        name: ["name", "title", "productname"],
        description: ["description"],
        category: ["category", "producttype", "type"],
        currency: ["currency"],
        priceAmount: ["price", "priceamount"],
        availability: ["availability", "stockstatus"],
        inventory: ["inventory", "quantity", "stock"],
        imageUrl: ["imageurl", "image", "imagelink"],
        productUrl: ["producturl", "url", "link"],
      };
      const headers = Object.keys(values[0]).reduce<Record<string, string>>(
        (result, header) => {
          result[key(header)] = header;
          return result;
        },
        {},
      );
      const column = (field: string) =>
        aliases[field].map((keyName) => headers[keyName]).find(Boolean);
      const missing = [
        "retailerId",
        "name",
        "priceAmount",
        "currency",
        "imageUrl",
      ].filter((field) => !column(field));
      if (missing.length)
        throw new Error(
          `Missing required columns: ${missing.join(", ")}. Use headers SKU, Name, Price, Currency, and Image URL.`,
        );
      const parsed = values.map((row, index) => {
        const value = (field: string, fallback = "") => {
          const header = column(field);
          return header ? String(row[header] ?? "").trim() : fallback;
        };
        return {
          retailerId: value("retailerId"),
          name: value("name"),
          description: value("description"),
          category: value("category", "Uncategorized"),
          currency: value("currency").toUpperCase(),
          priceAmount: value("priceAmount"),
          availability: value("availability", "in stock").toLowerCase(),
          imageUrl: value("imageUrl"),
          productUrl: value("productUrl"),
          inventory: value("inventory"),
        };
      });
      const invalid = parsed.findIndex(
        (product) =>
          !product.retailerId ||
          !product.name ||
          !product.priceAmount ||
          !/^[A-Z]{3}$/.test(product.currency) ||
          !/^https:\/\//i.test(product.imageUrl),
      );
      if (invalid >= 0)
        throw new Error(
          `Row ${invalid + 2} needs SKU, name, price, 3-letter currency, and a public HTTPS image URL.`,
        );
      const duplicateSku = parsed.findIndex(
        (product, index) =>
          parsed.findIndex(
            (other) => other.retailerId === product.retailerId,
          ) !== index,
      );
      if (duplicateSku >= 0)
        throw new Error(
          `Duplicate SKU in row ${duplicateSku + 2}. Each file must contain unique SKUs.`,
        );
      setImportRows(parsed);
      setImportFileName(file.name);
      setNotice(
        `Loaded ${parsed.length} products from ${file.name}. Review the required columns before sending to Meta.`,
      );
    } catch (readError) {
      setError(
        readError instanceof Error
          ? readError.message
          : "Could not read this spreadsheet.",
      );
    }
  }

  async function publishImport() {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const result = await postAction({
        action: "bulk_import",
        products: importRows,
      });
      await refreshRows();
      const failures = (result.results ?? [])
        .filter((row) => row.error)
        .slice(0, 4)
        .map((row) => `row ${row.row}: ${row.error}`)
        .join(" · ");
      setNotice(
        `Meta import complete: ${result.imported ?? 0} saved, ${result.failed ?? 0} failed.${failures ? ` ${failures}` : ""}`,
      );
      if (!result.failed) {
        setImportRows([]);
        setImportFileName("");
        setImportOpen(false);
      }
    } catch (actionError) {
      setError(
        actionError instanceof Error
          ? actionError.message
          : "Could not import products to Meta.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function deleteProduct(item: CatalogueItem) {
    if (
      !window.confirm(
        `Delete “${item.name}” from the Meta catalog? This also removes it from this workspace’s catalog view.`,
      )
    )
      return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await postAction({
        action: "delete_product",
        retailerId: item.retailer_id,
      });
      await refreshRows();
      setNotice("Product deleted from Meta and Novera.");
    } catch (actionError) {
      setError(
        actionError instanceof Error
          ? actionError.message
          : "Could not delete the Meta product.",
      );
    } finally {
      setBusy(false);
    }
  }

  const [pageIndex, setPageIndex] = useState(0);
  const filtered = rows.filter(
    (item) =>
      `${item.name} ${item.category} ${item.retailer_id}`
        .toLowerCase()
        .includes(search.toLowerCase()) &&
      (availability === "all" || item.availability === availability),
  );
  const size = 6;
  const page = Math.min(
    pageIndex,
    Math.max(0, Math.ceil(filtered.length / size) - 1),
  );
  const offset = page * size;
  return (
    <div>
      <div className="stockTools">
        <input
          value={search}
          aria-label="Search products or SKU"
          onChange={(event) => {
            setPageIndex(0);
            setSearch(event.target.value);
          }}
          placeholder="Search products or SKU"
          className="min-w-0 flex-1 rounded-xl border border-slate-300 px-3 py-2.5 text-sm"
        />
        <select
          value={availability}
          aria-label="Stock availability"
          onChange={(event) => {
            setPageIndex(0);
            setAvailability(event.target.value);
          }}
          className="rounded-xl border border-slate-300 px-3 py-2.5 text-sm"
        >
          <option value="all">All stock</option>
          {[
            "in stock",
            "out of stock",
            "preorder",
            "available for order",
            "discontinued",
          ].map((value) => (
            <option key={value}>{value}</option>
          ))}
        </select>
        {catalogId ? (
          <>
            <button
              disabled={!canManage || busy}
              onClick={() => void syncFromMeta()}
              className="rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-semibold disabled:opacity-50"
            >
              {busy ? "Working…" : "Sync"}
            </button>
            <button
              disabled={!canManage || busy}
              onClick={() => {
                setImportOpen((value) => !value);
                setError("");
              }}
              className="rounded-xl border border-indigo-200 px-4 py-2.5 text-sm font-semibold text-indigo-700 disabled:opacity-50"
            >
              {importOpen ? "Close import" : "Import"}
            </button>
            <button
              disabled={!canManage || busy}
              onClick={beginCreate}
              className="rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50"
            >
              Add product
            </button>
          </>
        ) : (
          <button
            disabled={!canManage || busy}
            onClick={() => void findCatalog()}
            className="rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50"
          >
            {busy ? "Checking Meta…" : "Find connected Meta catalog"}
          </button>
        )}
      </div>
      {importOpen && catalogId && (
        <Panel>
          <h3 className="font-semibold">Import products from Excel or CSV</h3>
          <p className="mt-1 text-sm text-slate-600">
            Choose an .xlsx, .xls, or .csv file. The first worksheet is read in
            your browser; only validated product rows are sent to Meta. Up to
            100 products per import.
          </p>
          <label className="mt-3 block text-sm font-medium">
            Product spreadsheet
            <input
              type="file"
              accept=".xlsx,.xls,.csv,.tsv"
              disabled={busy}
              onChange={(event) =>
                void readProductFile(event.target.files?.[0])
              }
              className="mt-2 block w-full text-sm"
            />
          </label>
          <p className="mt-2 text-xs text-slate-500">
            Required headers: SKU, Name, Price, Currency, Image URL. Optional:
            Description, Category/Product Type, Availability,
            Inventory/Quantity, Product URL. Image URLs must be publicly
            reachable HTTPS URLs.
          </p>
          {importFileName && (
            <p className="mt-3 text-sm font-medium">
              {importFileName} · {importRows.length} rows ready
            </p>
          )}
          {importRows.length > 0 && (
            <>
              <div className="mt-3 max-h-48 overflow-auto rounded-lg border border-slate-200">
                <table className="w-full min-w-[600px] text-left text-xs">
                  <thead className="sticky top-0 bg-slate-50">
                    <tr>
                      {["SKU", "Name", "Price", "Currency", "Availability"].map(
                        (header) => (
                          <th key={header} className="p-2">
                            {header}
                          </th>
                        ),
                      )}
                    </tr>
                  </thead>
                  <tbody>
                    {importRows.slice(0, 10).map((product, index) => (
                      <tr
                        key={`${product.retailerId}-${index}`}
                        className="border-t"
                      >
                        <td className="p-2">{product.retailerId}</td>
                        <td className="p-2">{product.name}</td>
                        <td className="p-2">{product.priceAmount}</td>
                        <td className="p-2">{product.currency}</td>
                        <td className="p-2">{product.availability}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="mt-2 text-xs text-slate-500">
                Showing up to 10 rows. Matching SKUs update existing Meta items;
                new SKUs create items.
              </p>
              <button
                disabled={busy || !canManage}
                onClick={() => void publishImport()}
                className="mt-3 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50"
              >
                {busy
                  ? "Publishing products…"
                  : `Publish ${importRows.length} products to Meta`}
              </button>
            </>
          )}
        </Panel>
      )}
      {catalogId && (
        <details className="stockInfo">
          <summary>Meta catalogue · {rows.length} products</summary>
          Catalogue ID {catalogId}. Sync imports changes from Meta. Edits and
          deletions also update Meta.
        </details>
      )}
      {!canManage && (
        <p className="mb-3 text-xs text-slate-500">
          Only a workspace owner or admin can sync or change Meta catalog
          products.
        </p>
      )}
      {error && (
        <p
          role="alert"
          className="mb-3 rounded-lg bg-rose-50 p-3 text-sm text-rose-800"
        >
          {error}
        </p>
      )}
      {notice && (
        <p
          role="status"
          className="mb-3 rounded-lg bg-emerald-50 p-3 text-sm text-emerald-900"
        >
          {notice}
        </p>
      )}
      {catalogChoices.length > 1 && (
        <Panel>
          <h3 className="font-semibold">
            Choose the catalog connected to this Messaging Account
          </h3>
          <div className="mt-3 flex flex-col gap-2 sm:flex-row">
            <select
              value={selectedCatalog}
              onChange={(event) => setSelectedCatalog(event.target.value)}
              className="min-w-0 flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm"
            >
              {catalogChoices.map((catalog) => (
                <option key={catalog.id} value={catalog.id}>
                  {catalog.name} · {catalog.id}
                </option>
              ))}
            </select>
            <button
              disabled={busy || !selectedCatalog}
              onClick={() => void connectSelectedCatalog()}
              className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
            >
              Connect catalog
            </button>
          </div>
        </Panel>
      )}
      {!catalogId && canManage && (
        <Panel>
          <h3 className="font-semibold">Connect by Catalog ID</h3>
          <p className="mt-2 text-sm text-slate-600">
            If Meta cannot list catalogs for this SMB account, paste the ID from
            Commerce Manager. Novera checks that the saved tenant token can
            access it before connecting.
          </p>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              void connectManualCatalog();
            }}
            className="mt-3 flex flex-col gap-2 sm:flex-row"
          >
            <input
              required
              inputMode="numeric"
              pattern="[0-9]{5,30}"
              value={manualCatalogId}
              onChange={(event) => setManualCatalogId(event.target.value)}
              placeholder="Meta Catalog ID"
              aria-label="Meta Catalog ID"
              className="min-w-0 flex-1 rounded-lg border border-slate-300 px-3 py-2.5 text-sm"
            />
            <button
              disabled={busy || !manualCatalogId.trim()}
              className="rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50"
            >
              {busy ? "Verifying…" : "Verify and connect"}
            </button>
          </form>
          <ol className="mt-4 list-decimal space-y-1 pl-5 text-xs text-slate-500">
            <li>
              Open{" "}
              <a
                href="https://business.facebook.com/commerce/"
                target="_blank"
                rel="noreferrer"
                className="font-semibold text-indigo-700 underline"
              >
                Meta Commerce Manager
              </a>{" "}
              and select the client’s business and catalog.
            </li>
            <li>
              Copy the numeric Catalog ID from the catalog’s details/settings or
              its Commerce Manager URL.
            </li>
            <li>
              Give the Meta system user access to that catalog and ensure the
              app/token has <code>catalog_management</code>.
            </li>
            <li>Enter the ID above, verify it, then sync the products.</li>
          </ol>
          <p className="mt-3 text-xs text-slate-500">
            Catalog access and WhatsApp product-message availability are
            separate. If you use product messages, also confirm the catalog is
            connected to the client’s WhatsApp number in Meta.
          </p>
        </Panel>
      )}
      {rows.length ? (
        filtered.length ? (
          <div className="stockList">
            <div className="stockPager">
              <span aria-live="polite">
                {offset + 1}–{Math.min(offset + size, filtered.length)} of{" "}
                {filtered.length}
              </span>
              <button
                className="square"
                aria-label="Previous products"
                disabled={!page}
                onClick={() => setPageIndex(page - 1)}
              >
                <ChevronLeft />
              </button>
              <button
                className="square"
                aria-label="Next products"
                disabled={offset + size >= filtered.length}
                onClick={() => setPageIndex(page + 1)}
              >
                <ChevronRight />
              </button>
            </div>
            {filtered.slice(offset, offset + size).map((item) => (
              <details name="catalogue-row" key={item.id} className="stockRow">
                <summary>
                  <span>
                    <strong>{item.name}</strong>
                    <small>
                      {item.retailer_id} · {item.category}
                    </small>
                  </span>
                  <span className="stockValue">
                    <strong>
                      {new Intl.NumberFormat(
                        item.currency === "INR" ? "en-IN" : "en-US",
                        {
                          style: "currency",
                          currency: /^[A-Z]{3}$/.test(item.currency)
                            ? item.currency
                            : "XXX",
                          minimumFractionDigits: 0,
                        },
                      ).format(Number(item.price_amount))}
                    </strong>
                    <small
                      data-state={
                        item.last_sync_status === "failed"
                          ? "failed"
                          : item.availability
                      }
                    >
                      {item.last_sync_status === "failed"
                        ? "Sync failed"
                        : item.availability.replaceAll("_", " ")}
                      {item.inventory != null && " · " + item.inventory}
                    </small>
                  </span>
                  <ChevronDown size={16} />
                </summary>
                <div className="stockMore">
                  <p>{item.description}</p>
                  <p>
                    Stock quantity · {item.inventory ?? "Not provided"} · Sync
                    status · {item.last_sync_status}
                  </p>
                  {item.product_url && (
                    <a
                      href={item.product_url}
                      target="_blank"
                      rel="noreferrer"
                      className="mt-2 block truncate text-xs text-indigo-700"
                    >
                      Open product page
                    </a>
                  )}
                  <p className="mt-2 text-[11px] text-slate-400">
                    Meta sync {new Date(item.meta_synced_at).toLocaleString()}
                    {item.additional_image_urls?.length
                      ? ` · ${item.additional_image_urls.length + 1} images`
                      : ""}
                  </p>
                  {item.last_sync_error && (
                    <p className="mt-2 text-xs text-rose-700">
                      {item.last_sync_error}
                    </p>
                  )}
                  <div className="mt-3 flex gap-2">
                    <button
                      disabled={!canManage || busy}
                      onClick={() => beginEdit(item)}
                      className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold disabled:opacity-50"
                    >
                      Edit / stock
                    </button>
                    <button
                      disabled={!canManage || busy}
                      onClick={() => void deleteProduct(item)}
                      className="rounded-lg border border-rose-200 px-3 py-2 text-xs font-semibold text-rose-700 disabled:opacity-50"
                    >
                      Delete
                    </button>
                  </div>
                </div>
              </details>
            ))}
          </div>
        ) : (
          <Panel>No products match these filters.</Panel>
        )
      ) : (
        <Panel>
          {catalogId
            ? "The connected Meta catalog is empty. Add your first product here or sync again after adding products in Commerce Manager."
            : "Connect a catalog already linked to this WhatsApp Messaging Account. Novera will use the tenant’s saved Meta token on the server; it is never sent to the browser."}
        </Panel>
      )}
      {formOpen && (
        <div className="fixed inset-0 z-40 grid place-items-center overflow-y-auto bg-slate-950/40 p-4">
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="catalogue-product-title"
            className="my-6 w-full max-w-xl rounded-2xl bg-white p-5 shadow-xl sm:p-6"
          >
            <div className="flex items-center justify-between gap-3">
              <h2 id="catalogue-product-title" className="text-lg font-bold">
                {editing ? "Edit Meta product" : "Add Meta product"}
              </h2>
              <button
                onClick={() => {
                  setFormOpen(false);
                  setEditing(null);
                }}
                className="text-sm text-slate-500"
              >
                Cancel
              </button>
            </div>
            <form
              onSubmit={saveProduct}
              className="mt-4 grid gap-3 sm:grid-cols-2"
            >
              <label className="text-xs font-semibold">
                Product name
                <input
                  required
                  maxLength={200}
                  value={draft.name}
                  onChange={(event) =>
                    setDraft((current) => ({
                      ...current,
                      name: event.target.value,
                    }))
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm font-normal"
                />
              </label>
              <label className="text-xs font-semibold">
                Retailer ID / SKU
                <input
                  required
                  maxLength={100}
                  disabled={Boolean(editing)}
                  value={draft.retailerId}
                  onChange={(event) =>
                    setDraft((current) => ({
                      ...current,
                      retailerId: event.target.value,
                    }))
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm font-normal disabled:bg-slate-50"
                />
              </label>
              <label className="text-xs font-semibold">
                Price
                <input
                  required
                  min="0"
                  step="0.01"
                  type="number"
                  value={draft.priceAmount}
                  onChange={(event) =>
                    setDraft((current) => ({
                      ...current,
                      priceAmount: event.target.value,
                    }))
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm font-normal"
                />
              </label>
              <label className="text-xs font-semibold">
                Currency (ISO 4217)
                <input
                  required
                  minLength={3}
                  maxLength={3}
                  value={draft.currency}
                  onChange={(event) =>
                    setDraft((current) => ({
                      ...current,
                      currency: event.target.value.toUpperCase(),
                    }))
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm font-normal uppercase"
                />
              </label>
              <label className="text-xs font-semibold">
                Availability
                <select
                  value={draft.availability}
                  onChange={(event) =>
                    setDraft((current) => ({
                      ...current,
                      availability: event.target.value,
                    }))
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm font-normal"
                >
                  {[
                    "in stock",
                    "out of stock",
                    "preorder",
                    "available for order",
                    "discontinued",
                  ].map((value) => (
                    <option key={value}>{value}</option>
                  ))}
                </select>
              </label>
              <label className="text-xs font-semibold">
                Inventory count
                <input
                  min="0"
                  step="1"
                  type="number"
                  value={draft.inventory}
                  onChange={(event) =>
                    setDraft((current) => ({
                      ...current,
                      inventory: event.target.value,
                    }))
                  }
                  placeholder="Optional"
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm font-normal"
                />
              </label>
              <label className="text-xs font-semibold sm:col-span-2">
                Public HTTPS image URL
                <input
                  required
                  type="url"
                  value={draft.imageUrl}
                  onChange={(event) =>
                    setDraft((current) => ({
                      ...current,
                      imageUrl: event.target.value,
                    }))
                  }
                  placeholder="https://…"
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm font-normal"
                />
              </label>
              <label className="text-xs font-semibold sm:col-span-2">
                Product page URL
                <input
                  type="url"
                  value={draft.productUrl}
                  onChange={(event) =>
                    setDraft((current) => ({
                      ...current,
                      productUrl: event.target.value,
                    }))
                  }
                  placeholder="https://… (optional)"
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm font-normal"
                />
              </label>
              <label className="text-xs font-semibold sm:col-span-2">
                Category
                <input
                  maxLength={750}
                  value={draft.category}
                  onChange={(event) =>
                    setDraft((current) => ({
                      ...current,
                      category: event.target.value,
                    }))
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm font-normal"
                />
              </label>
              <label className="text-xs font-semibold sm:col-span-2">
                Description
                <textarea
                  maxLength={5000}
                  rows={4}
                  value={draft.description}
                  onChange={(event) =>
                    setDraft((current) => ({
                      ...current,
                      description: event.target.value,
                    }))
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm font-normal"
                />
              </label>
              {error && (
                <p
                  role="alert"
                  className="sm:col-span-2 rounded-lg bg-rose-50 p-3 text-sm text-rose-800"
                >
                  {error}
                </p>
              )}
              <button
                disabled={busy}
                className="sm:col-span-2 rounded-xl bg-indigo-600 px-4 py-3 text-sm font-semibold text-white disabled:opacity-50"
              >
                {busy ? "Saving to Meta…" : "Save to Meta catalog"}
              </button>
            </form>
            <p className="mt-3 text-xs text-slate-500">
              Meta requires an image URL that is publicly reachable over HTTPS.
              Saving publishes the change to the connected Meta catalog.
            </p>
          </section>
        </div>
      )}
    </div>
  );
}
