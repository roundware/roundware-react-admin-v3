import { useEffect, useState } from "react";
import { getBranding, getThemeSchema } from "../pages/Publish/api";
import { contrastTextOn, ProjectPalette } from "./themeColors";

export type { ProjectPalette } from "./themeColors";

// Per project, for the session: the palette changes only in Look & Feel,
// which forgets it on save (forgetProjectPalette).
const cache = new Map<number, Promise<ProjectPalette>>();

/** After the project's colors are saved: the next use reads them again. */
export const forgetProjectPalette = (projectId: number) => cache.delete(projectId);

function load(projectId: number): Promise<ProjectPalette> {
  if (!cache.has(projectId)) {
    cache.set(
      projectId,
      Promise.all([getThemeSchema(), getBranding(projectId)]).then(([schema, branding]) => {
        const saved: Record<string, string | undefined> = branding.theme_json?.palette ?? {};
        const value = (key: string) => saved[key] || schema.colors.find((r) => r.key === key)?.default || "";
        const primary = value("primary");
        const secondary = value("secondary");
        return {
          primary,
          secondary,
          // Text colors default to "" (automatic): worked out as the app does.
          onPrimary: value("onPrimary") || contrastTextOn(primary),
          onSecondary: value("onSecondary") || contrastTextOn(secondary),
        };
      })
    );
  }
  return cache.get(projectId)!;
}

/**
 * The web app's effective colors for a project — what it saved over the
 * Roundware defaults (server docs/015) — so the admin can draw things as
 * the app will, e.g. a speaker with no color of its own in the Accent color.
 * Null until loaded.
 */
export function useProjectPalette(projectId: number | undefined): ProjectPalette | null {
  const [palette, setPalette] = useState<ProjectPalette | null>(null);
  useEffect(() => {
    if (!projectId) return;
    let cancelled = false;
    load(projectId)
      .then((p) => !cancelled && setPalette(p))
      .catch(() => cache.delete(projectId));
    return () => {
      cancelled = true;
    };
  }, [projectId]);
  return palette;
}
