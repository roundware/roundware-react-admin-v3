// The web app's color rules, for drawing things in the admin as the app will
// (twin of the framework's shared/theme/palette.ts and roleColors.ts; the
// admin doesn't use the framework's v3 build yet).

const rgbOf = (hex: string): number[] => {
  const full = hex.trim().replace(/^#([a-f\d])([a-f\d])([a-f\d])$/i, "#$1$1$2$2$3$3");
  const m = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})/i.exec(full);
  return m ? [1, 2, 3].map((i) => parseInt(m[i], 16)) : [0, 0, 0];
};

/** Relative luminance of a hex color, per WCAG. */
export const luminance = (hex: string): number => {
  const [r, g, b] = rgbOf(hex).map((v) => {
    const c = v / 255;
    return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

/** WCAG contrast ratio between two colors, 1 to 21. */
export const contrast = (a: string, b: string): number => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

/** Automatic text on a color: white when it stands out 3:1, else near-black. */
export const contrastTextOn = (hex: string): string => (contrast("#ffffff", hex) >= 3 ? "#ffffff" : "#212121");

/** A project's colors as the app uses them: Accent and Base, and the text on
 *  each (chosen, or automatic). */
export interface ProjectPalette {
  primary: string;
  secondary: string;
  onPrimary: string;
  onSecondary: string;
}

// Role names a map color in config can use. "text" is the text on the Base;
// "brand", "backdrop" and "card" are the names from before 2026-12-04 (the
// Card color is gone; "card" means the text on the Base, as it was by default).
const ROLE_KEYS: Record<string, keyof ProjectPalette> = {
  accent: "primary",
  base: "secondary",
  text: "onSecondary",
  brand: "primary",
  backdrop: "secondary",
  card: "onSecondary",
};

/** The current name for a role, for a role saved under its old name. */
export const ROLE_RENAMES: Record<string, string> = { brand: "accent", backdrop: "base", card: "text" };

const ROLE = /^(accent|base|text|brand|backdrop|card)(\/\d{1,3})?$/;

/** A config color — hex, or a theme role like "accent/25" — as #rrggbb. */
export const resolveColor = (value: string | null | undefined, palette: ProjectPalette): string | null => {
  if (!value) return null;
  const role = ROLE.exec(value.trim());
  const hex = role ? palette[ROLE_KEYS[role[1]]] : value;
  return /^#[0-9a-f]{6}/i.test(hex) ? hex.slice(0, 7) : null;
};
