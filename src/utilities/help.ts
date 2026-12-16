// ---------------------------------------------------------------------------
// Links to the help site, help.roundware.app (rw-platform/roundware-help;
// its outline.md, "Help in the Admin", is where these were decided).
//
// HELP is every help page the Admin links to. Its addresses must stay put on
// the help site; `node scripts/check-help-links.mjs` checks each one is live.
// PAGE_HELP is the map from an Admin page to its help, for the "?" in the
// top bar: the first part of the address after /project/:id, or of a page
// outside a project. Every page in the menu is listed, those with no page of
// their own yet as "home", and the check script fails on one left out.
// ---------------------------------------------------------------------------

export const HELP_SITE = "https://help.roundware.app";

export const HELP = {
  home: "/",
  findingYourWay: "/start/finding-your-way-around/",
  firstProject: "/start/creating-your-first-project/",
  tagsVideo: "/start/tags-filters-and-menus/",
  contributions: "/start/managing-contributions/",
  playbackVideo: "/start/playback/",
  lookAndFeel: "/start/look-and-feel/",
  publishing: "/start/publishing/",
  projects: "/concepts/projects/",
  playback: "/concepts/playback/",
  testAndLive: "/concepts/test-and-live/",
  participants: "/concepts/participants/",
  languages: "/concepts/languages/",
  bulkUpload: "/guides/bulk-upload/",
  notifications: "/guides/notifications/",
  customUrl: "/guides/custom-url/",
  embed: "/guides/embed/",
  versions: "/guides/versions/",
  team: "/guides/team/",
  plan: "/guides/plan/",
} as const;

export type HelpPage = keyof typeof HELP;

export const helpUrl = (page: HelpPage): string => HELP_SITE + HELP[page];

/** Admin page (first part of its address) → its help. */
export const PAGE_HELP: Record<string, HelpPage> = {
  // The Dashboard, and choosing or making a project.
  "": "findingYourWay",
  projects: "projects",
  wizard: "firstProject",
  // Content
  assets: "contributions",
  speakers: "playbackVideo",
  notifications: "notifications",
  // Design
  customize: "lookAndFeel",
  "app-copy": "lookAndFeel",
  "audio-lab": "playbackVideo",
  audiotracks: "playbackVideo",
  tags: "tagsVideo",
  uigroups: "tagsVideo",
  // Launch
  "test-app": "publishing",
  publish: "publishing",
  // Activity
  participants: "participants",
  sessions: "home",
  session_map: "home",
  listeninghistoryitems: "home",
  events: "home",
  // Advanced
  timedassets: "home",
  tagcategories: "tagsVideo",
  languages: "languages",
  // Organization
  team: "team",
  settings: "home",
  plan: "plan",
  // Platform (superusers)
  tenants: "home",
  "platform-projects": "home",
  "platform-notifications": "home",
  "plan-limits": "plan",
};

/** The help for the page at this address (a router pathname). */
export function helpForPath(pathname: string): HelpPage {
  const rest = pathname.replace(/^\/project\/\d+/, "");
  const first = rest.split("/").filter(Boolean)[0] ?? "";
  return PAGE_HELP[first] ?? "home";
}
