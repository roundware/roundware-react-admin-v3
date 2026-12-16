import {
  AccountTree,
  Business,
  Campaign,
  CategoryOutlined,
  DesignServices,
  Groups,
  Insights,
  Inventory2Outlined,
  Palette,
  PlayCircleOutline,
  Settings,
  Speed,
  TextFields,
  Translate,
  Tune,
  ReportProblemOutlined,
} from "@mui/icons-material";
import DashboardIcon from "@mui/icons-material/Dashboard";
import PeopleOutline from "@mui/icons-material/PeopleOutline";
import NotificationsNone from "@mui/icons-material/NotificationsNone";
import GraphicEq from "@mui/icons-material/GraphicEq";
import DefaultIcon from "@mui/icons-material/ViewList";
import PublicIcon from "@mui/icons-material/Public";
import { Box, Link, useMediaQuery } from "@mui/material";
import * as React from "react";
import {
  Menu as RAMenu,
  MenuItemLink,
  MenuProps,
  usePermissions,
  useResourceDefinitions,
  useSidebarState,
} from "react-admin";
import { useProjects } from "../../context/ProjectsContext";
import SubMenu from "./SubMenu";
import { PRIVACY_URL, TERMS_URL } from "../common/AgreeToTerms";
import { helpUrl } from "../../utilities/help";

// ---------------------------------------------------------------------------
// The sidebar, grouped by what people come to do rather than by how the data
// is stored, and trimmed to the person's role.
//
// Hiding is for clarity only: the server refuses what a role can't do. Each
// item names the lowest role that can use it — for anything that saves, the
// lowest role the server lets save it (content: editor; project settings,
// look, sound, publishing, invitations: admin; plan and organization: owner).
// A group with nothing left to show disappears.
// ---------------------------------------------------------------------------

type Role = "viewer" | "editor" | "admin" | "owner" | "superuser";
const RANK: Record<Role, number> = { viewer: 0, editor: 1, admin: 2, owner: 3, superuser: 4 };

interface Item {
  key: string;
  label: string;
  /** Path within the project (`/project/:id/<path>`), or an absolute path. */
  path: string;
  /** Needs a selected project; tenant-wide pages don't. */
  inProject: boolean;
  min: Role;
  icon?: JSX.Element;
}

interface Group {
  key: string;
  label: string;
  icon: JSX.Element;
  items: Item[];
  /** Open the first time someone sees it; after that their choice is kept. */
  openByDefault: (role: Role) => boolean;
}

/** A project page backed by a react-admin resource (its icon comes from App.tsx). */
const resource = (name: string, label: string, min: Role): Item => ({
  key: name,
  label,
  path: name,
  inProject: true,
  min,
});

const page = (key: string, label: string, path: string, min: Role, icon: JSX.Element): Item => ({
  key,
  label,
  path,
  inProject: true,
  min,
  icon,
});

const GROUPS: Group[] = [
  {
    key: "content",
    label: "Content",
    icon: <Inventory2Outlined />,
    openByDefault: () => true,
    items: [
      resource("assets", "Contributions", "viewer"),
      resource("speakers", "Speakers", "viewer"),
      // Who hears about new contributions (server docs/019).
      page("notifications", "Notifications", "notifications", "admin", <NotificationsNone />),
    ],
  },
  {
    key: "design",
    label: "Design",
    icon: <DesignServices />,
    openByDefault: () => true,
    items: [
      page("customize", "Look & Feel", "customize", "admin", <Palette />),
      // The app's built-in copy, and the project's own, per language.
      page("app-copy", "App Copy", "app-copy", "admin", <TextFields />),
      page("audio-lab", "Audio Lab", "audio-lab", "admin", <GraphicEq />),
      // Audio tracks: how contributions are played — which, when, how they
      // fade. Beside Audio Lab, which shapes how speakers sound.
      resource("audiotracks", "Playback Settings", "editor"),
      resource("tags", "Tags", "editor"),
      resource("uigroups", "Filters & Menus", "editor"),
      // The selected project's own settings (projects/:id is its edit page).
      page("project", "Project Settings", "projects/:id", "admin", <AccountTree />),
    ],
  },
  {
    key: "launch",
    label: "Launch",
    icon: <Campaign />,
    openByDefault: () => true,
    items: [
      page("test-app", "Test App", "test-app", "viewer", <PlayCircleOutline />),
      page("publish", "Publish", "publish", "admin", <PublicIcon />),
    ],
  },
  {
    key: "activity",
    label: "Activity",
    icon: <Insights />,
    openByDefault: () => false,
    items: [
      page("participants", "Participants", "participants", "admin", <PeopleOutline />),
      resource("sessions", "Sessions", "admin"),
      resource("listeninghistoryitems", "Listen History", "admin"),
      resource("events", "Events", "admin"),
    ],
  },
  {
    key: "advanced",
    label: "Advanced",
    icon: <Tune />,
    // Superusers work in here; for everyone else it stays out of the way.
    openByDefault: (role) => role === "superuser",
    items: [
      resource("timedassets", "Timed Assets", "editor"),
      resource("tagcategories", "Tag Categories", "editor"),
      { ...resource("languages", "Languages", "admin"), icon: <Translate /> },
      // "Translations" (raw localization rows) is gone: every text is
      // translated where it's edited, and the app's own copy on App
      // Copy. The resource stays registered for direct links.
    ],
  },
  {
    key: "organization",
    label: "Organization",
    icon: <Groups />,
    // Visited now and then, not daily.
    openByDefault: () => false,
    items: [
      { key: "team", label: "Team", path: "/team", inProject: false, min: "viewer", icon: <Groups /> },
      { key: "settings", label: "Settings", path: "/settings", inProject: false, min: "owner", icon: <Settings /> },
      { key: "plan", label: "Plan", path: "/plan", inProject: false, min: "admin", icon: <Speed /> },
    ],
  },
  {
    key: "platform",
    label: "Platform",
    icon: <Business />,
    openByDefault: () => true,
    items: [
      { key: "tenants", label: "Tenants", path: "/tenants", inProject: false, min: "superuser", icon: <Business /> },
      // Every organization's projects in one list.
      { key: "all-projects", label: "All Projects", path: "/platform-projects", inProject: false, min: "superuser", icon: <CategoryOutlined /> },
      // Sign-ups at once, the rest in a digest (server docs/026).
      { key: "platform-notifications", label: "Notifications", path: "/platform-notifications", inProject: false, min: "superuser", icon: <NotificationsNone /> },
      // Over a smaller plan: approve taking projects offline, then deleting (server docs/044).
      { key: "plan-limits", label: "Plan limits", path: "/plan-limits", inProject: false, min: "superuser", icon: <ReportProblemOutlined /> },
    ],
  },
];

// Which groups are open, per person, in this browser. A convenience only:
// without storage the defaults apply.
const OPEN_KEY = "rw-admin-menu-open";
const readOpen = (): Record<string, boolean> => {
  try {
    return JSON.parse(localStorage.getItem(OPEN_KEY) || "{}") ?? {};
  } catch {
    return {};
  }
};
const writeOpen = (open: Record<string, boolean>) => {
  try {
    localStorage.setItem(OPEN_KEY, JSON.stringify(open));
  } catch {
    /* not kept; the menu still works */
  }
};

export const Menu = (props: MenuProps) => {
  const resources = useResourceDefinitions();
  const { selectedProject } = useProjects();
  const [sidebarOpen, setSidebarOpen] = useSidebarState();
  const { permissions } = usePermissions();
  const role: Role = permissions?.isSuperuser
    ? "superuser"
    : permissions?.role in RANK
      ? (permissions.role as Role)
      : "viewer";
  const allowed = (item: Item) => RANK[role] >= RANK[item.min];

  const isBigScreen = useMediaQuery(`(min-width:1024px)`);
  const openMenu = () => setSidebarOpen(true);
  const closeMenu = () => {
    if (!isBigScreen) setSidebarOpen(false);
  };

  const [open, setOpen] = React.useState<Record<string, boolean>>(readOpen);
  const isOpen = (g: Group) => open[g.key] ?? g.openByDefault(role);
  const toggle = (g: Group) =>
    setOpen((prev) => {
      const next = { ...prev, [g.key]: !(prev[g.key] ?? g.openByDefault(role)) };
      writeOpen(next);
      return next;
    });

  const href = (item: Item): string => {
    const pid = selectedProject?.id;
    if (!item.inProject) {
      // Tenant-wide pages, but opened within the selected project when there
      // is one: a bare /team left the project, and the sidebar with it.
      return pid ? `/project/${pid}${item.path}` : item.path;
    }
    return `/project/${pid}/${item.path.replace(":id", String(pid))}`.replace(/\/$/, "");
  };

  const icon = (item: Item) => {
    if (item.icon) return item.icon;
    const Icon = resources[item.key]?.icon;
    return Icon ? <Icon /> : <DefaultIcon />;
  };

  const link = (item: Item) => (
    <MenuItemLink key={item.key} to={{ pathname: href(item) }} primaryText={item.label} leftIcon={icon(item)} />
  );

  return (
    <RAMenu {...props} sx={{ pt: "30px" }}>
      <div onMouseEnter={openMenu} onMouseLeave={closeMenu}>
        {/* The Dashboard is also where projects are switched and created;
            without a project, it's where one is chosen or made. */}
        {selectedProject
          ? link({ key: "dashboard", label: "Dashboard", path: "", inProject: true, min: "viewer", icon: <DashboardIcon /> })
          : link({ key: "dashboard", label: "Dashboard", path: "/", inProject: false, min: "viewer", icon: <DashboardIcon /> })}

        {GROUPS.map((g) => {
          const items = g.items.filter((i) => allowed(i) && (!i.inProject || selectedProject));
          if (!items.length) return null;
          return (
            <SubMenu
              key={g.key}
              isOpen={isOpen(g)}
              name={g.label}
              dense={false}
              handleToggle={() => toggle(g)}
              icon={g.icon}
            >
              {items.map(link)}
            </SubMenu>
          );
        })}
      </div>
      {/* The help site, and the documents everyone using the admin agreed
          to (roundware.app). */}
      {sidebarOpen && (
        <Box sx={{ px: 2, py: 2, mt: 1, fontSize: 12, color: "text.secondary", display: "flex", gap: 1.5 }}>
          <Link href={helpUrl("home")} target="_blank" rel="noopener" color="inherit" underline="hover">
            Help
          </Link>
          <Link href={TERMS_URL} target="_blank" rel="noopener" color="inherit" underline="hover">
            Terms
          </Link>
          <Link href={PRIVACY_URL} target="_blank" rel="noopener" color="inherit" underline="hover">
            Privacy
          </Link>
        </Box>
      )}
    </RAMenu>
  );
};
