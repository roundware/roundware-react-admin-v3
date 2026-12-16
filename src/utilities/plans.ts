// ---------------------------------------------------------------------------
// Plans and usage — shared by onboarding, the Plan page and the usage meters.
// See roundware-server-v3 docs/013-quotas.md.
// ---------------------------------------------------------------------------
import { apiFetcher } from "../roundwareDataProvider/tokenAuthProvider";

/** -1 means unlimited, for every limit. */
export const UNLIMITED = -1;

export interface PlanData {
  id: number;
  name: string;
  max_projects: number;
  /** One pool per tenant: every asset plus every speaker, across projects. */
  max_contributions: number;
  max_storage_mb: number;
  max_recording_length_sec: number;
  max_members: number;
  price_cents_monthly: number;
  /** A project's own web address (server docs/028). */
  allows_custom_domain?: boolean;
  /** Custom CSS in Look & Feel (server docs/029). */
  allows_custom_css?: boolean;
  /** Projects can turn off the "Made with Roundware" link (server docs/038). */
  allows_hiding_credit?: boolean;
}

export interface LimitUsage {
  used: number;
  limit: number;
}

export interface Usage {
  /** Null for a tenant with no subscription, which has no limits. */
  plan: PlanData | null;
  projects: LimitUsage;
  contributions: LimitUsage & {
    /** Where published projects stop offering to record (limit + 10%). */
    pause_at: number | null;
    open: boolean;
  };
  members: LimitUsage;
  /** While false, any plan can be chosen and nothing is charged. */
  billing_enabled: boolean;
}

export async function fetchUsage(): Promise<Usage> {
  const { json } = await apiFetcher("/billing/usage/");
  return json as Usage;
}

export async function fetchPlans(): Promise<PlanData[]> {
  const { json } = await apiFetcher("/billing/plans/");
  return json as PlanData[];
}

export async function switchPlan(planId: number): Promise<void> {
  await apiFetcher("/billing/subscription/", {
    method: "PATCH",
    body: JSON.stringify({ plan_id: planId }),
    headers: new Headers({ "Content-Type": "application/json" }),
  });
}

/** Share of the limit used, 0–100+; null when unlimited. */
export function percentUsed({ used, limit }: LimitUsage): number | null {
  if (limit === UNLIMITED) return null;
  if (limit === 0) return used > 0 ? 100 : 0;
  return (used / limit) * 100;
}

/** Amber from 80%, red from 100% (docs/013 §4). */
export function meterColor(pct: number | null): "primary" | "warning" | "error" {
  if (pct === null || pct < 80) return "primary";
  return pct < 100 ? "warning" : "error";
}

export function formatLimit(n: number): string {
  return n === UNLIMITED ? "unlimited" : n.toLocaleString();
}

function plural(n: number, one: string, many = `${one}s`): string {
  return `${n.toLocaleString()} ${n === 1 ? one : many}`;
}

/** Human-readable feature list for a plan. */
export function planFeatures(p: PlanData): string[] {
  return [
    p.max_projects === UNLIMITED ? "Unlimited projects" : plural(p.max_projects, "project"),
    p.max_contributions === UNLIMITED
      ? "Unlimited media items"
      : `${plural(p.max_contributions, "media item")}, across all projects`,
    p.max_members === UNLIMITED ? "Unlimited team members" : plural(p.max_members, "team member"),
    ...(p.allows_custom_domain ? ["A custom URL for each project"] : []),
    ...(p.allows_custom_css ? ["Custom CSS"] : []),
    ...(p.allows_hiding_credit ? ['Turn off "Made with Roundware"'] : []),
  ];
}

export function formatPrice(cents: number): { amount: string; period: string } {
  if (cents === 0) return { amount: "$0", period: "forever" };
  return { amount: `$${Math.round(cents / 100)}`, period: "/month" };
}

// ---------------------------------------------------------------------------
// Over a smaller plan's limits (server core/overage.py, docs/044): 60 days,
// then the projects that put it over go offline, then 90 days later they're
// deleted; each of those two steps only once a superuser approves it.
// ---------------------------------------------------------------------------

export type OverageState = "grace" | "offline_due" | "offline" | "delete_due" | "ended";

export interface OverageProject {
  id: number;
  name: string;
  /** Its media items: assets and speakers. */
  media: number;
  /** Would go offline when the 60 days are up (before then only). */
  goes_offline: boolean;
  /** Offline now, because of the plan. */
  offline: boolean;
}

export interface Overage {
  id: number;
  tenant_id: number;
  tenant_name: string;
  tenant_slug: string;
  plan: string;
  state: OverageState;
  started_at: string;
  /** When the current step falls due: the end of the 60 days, then deletion. */
  due_at: string;
  /** What's over, as sentences. */
  over: string[];
  keep_project_ids: number[] | null;
  projects: OverageProject[];
  offline_at: string | null;
  offline_approved_by: string;
  ended_at: string | null;
  end_reason: string;
}

export async function fetchOverage(): Promise<Overage | null> {
  const { json } = await apiFetcher("/billing/overage/");
  return (json as Overage) ?? null;
}

export async function keepProjects(projectIds: number[]): Promise<Overage> {
  const { json } = await apiFetcher("/billing/overage/", {
    method: "PATCH",
    body: JSON.stringify({ project_ids: projectIds }),
    headers: new Headers({ "Content-Type": "application/json" }),
  });
  return json as Overage;
}

export function formatDay(iso: string | null): string {
  return iso
    ? new Date(iso).toLocaleDateString(undefined, { year: "numeric", month: "long", day: "numeric" })
    : "";
}
