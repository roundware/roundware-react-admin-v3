// ---------------------------------------------------------------------------
// Look & feel: the web app's two colors (Base and Accent) and the text on
// each, its fonts, and a few style choices — corners, button shape, button
// text, text size (roundware-server-v3 docs/015-theming.md; two colors since
// the color audit, 2026-12-04).
//
// Roles, labels, descriptions, defaults and the font list all come from
// GET /branding/schema/, the same definitions /config/ uses to fill in the
// live app — so what this panel shows for an unset color is what
// participants see.
//
// Only colors the author actually picks are saved. Anything left alone stays
// "use the default", so a later change to the defaults reaches it. (The old
// panel saved whatever its pickers showed as soon as it loaded, which is how
// MUI's stock purple ended up stored in projects no one had styled.)
// ---------------------------------------------------------------------------
import React, { useEffect, useRef, useState } from "react";
import { HOME_BUTTON_LABELS, HOME_DARKENING, SPLASH_DARKENING } from "./SplashDarkening";

/** Style choices set beside the image they apply to (SplashDarkening):
 *  left out here, and kept as saved when this panel saves. */
const PLACED_ELSEWHERE = [SPLASH_DARKENING, HOME_DARKENING, HOME_BUTTON_LABELS];
import {
  Alert,
  Box,
  Button,
  CircularProgress,
  MenuItem,
  Stack,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
} from "@mui/material";
import { contrast, contrastTextOn } from "../../hooks/themeColors";
import { forgetProjectPalette } from "../../hooks/useProjectPalette";
import {
  ColorRole,
  errMessage,
  getBranding,
  getThemeSchema,
  patchBranding,
  ThemeSchema,
} from "./api";

type RoleKey = ColorRole["key"];
type Palette = Partial<Record<RoleKey, string>>;
/** Chosen style options by key, and headingFont; absent means the default. */
type Style = Record<string, string>;

interface Props {
  projectId: number;
  onSaved?: () => void;
}

// --- Contrast (WCAG 2) -----------------------------------------------------

/**
 * Plain-language warnings for colors that may be hard to use. The Accent is
 * drawn on the Base (buttons, and thin marks such as a selected tab or a
 * checkbox), so it needs to stand apart: 3:1 is WCAG's minimum for controls.
 * A text color left on Automatic always reads (the app picks white or
 * black); a picked one is checked against 4.5:1, WCAG's minimum for text.
 */
function warnings(p: Record<RoleKey, string>, chosen: Palette, roles: ColorRole[]): string[] {
  const label = (k: RoleKey) => roles.find((r) => r.key === k)?.label ?? k;
  const out: string[] = [];
  const accent = contrast(p.primary, p.secondary);
  if (accent < 3)
    out.push(
      `${label("primary")} is hard to see on the ${label("secondary")} (contrast ${accent.toFixed(1)}:1; aim for at least 3:1). ` +
        `Buttons still use it, but selected tabs, checkboxes and sliders use the text color instead. Make one of the two lighter or darker.`
    );
  for (const r of roles) {
    if (!r.on || !chosen[r.key]) continue;
    const ratio = contrast(p[r.key], p[r.on]);
    if (ratio < 4.5)
      out.push(
        `${label(r.key)} is hard to read on the ${label(r.on)} (contrast ${ratio.toFixed(1)}:1; aim for at least 4.5:1). ` +
          `Pick another color, or use Automatic.`
      );
  }
  return out;
}

// --- Panel -----------------------------------------------------------------

const LookAndFeelPanel: React.FC<Props> = ({ projectId, onSaved }) => {
  const [schema, setSchema] = useState<ThemeSchema | null>(null);
  const [chosen, setChosen] = useState<Palette>({});
  const [font, setFont] = useState("");
  const [style, setStyle] = useState<Style>({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const debounce = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    let cancelled = false;
    Promise.all([getThemeSchema(), getBranding(projectId)])
      .then(([s, b]) => {
        if (cancelled) return;
        setSchema(s);
        // Only the roles there are now: a Card color saved before 2026-12-04
        // is left behind (the server drops it on the next save).
        const saved: Record<string, string | undefined> = b.theme_json?.palette ?? {};
        setChosen(Object.fromEntries(s.colors.filter((r) => saved[r.key]).map((r) => [r.key, saved[r.key]])));
        setFont(b.google_font_family ?? "");
        setStyle({ ...(b.theme_json?.style ?? {}) });
      })
      .catch((e) => !cancelled && setError(errMessage(e)));
    return () => {
      cancelled = true;
    };
  }, [projectId]);

  useEffect(() => () => {
    if (debounce.current) clearTimeout(debounce.current);
  }, []);

  /** Saved only from user edits, never on load. */
  const save = (palette: Palette, fontFamily: string, styleChoices: Style) => {
    if (debounce.current) clearTimeout(debounce.current);
    debounce.current = setTimeout(async () => {
      setSaving(true);
      setError(null);
      try {
        // Splash darkening is set beside the splash image (SplashDarkening):
        // keep whatever is saved for it now, not this panel's copy.
        const savedStyle = (await getBranding(projectId)).theme_json?.style ?? {};
        const styleOut: Style = Object.fromEntries(
          Object.entries(styleChoices).filter(([k]) => !PLACED_ELSEWHERE.includes(k))
        );
        for (const k of PLACED_ELSEWHERE) if (savedStyle[k]) styleOut[k] = savedStyle[k];
        forgetProjectPalette(projectId);
        await patchBranding(projectId, {
          theme_json: {
            ...(Object.keys(palette).length ? { palette } : {}),
            ...(Object.keys(styleOut).length ? { style: styleOut } : {}),
          },
          google_font_family: fontFamily,
        });
        onSaved?.();
      } catch (e) {
        setError(errMessage(e));
      } finally {
        setSaving(false);
      }
    }, 600);
  };

  if (!schema) {
    return error ? (
      <Alert severity="error">{error}</Alert>
    ) : (
      <Box sx={{ display: "flex", justifyContent: "center", p: 2 }}>
        <CircularProgress size={24} />
      </Box>
    );
  }

  // The colors as the app will use them: a text color left on Automatic is
  // white or near-black, whichever reads on its color.
  const effective = {} as Record<RoleKey, string>;
  for (const r of schema.colors) if (!r.on) effective[r.key] = chosen[r.key] || r.default;
  for (const r of schema.colors) if (r.on) effective[r.key] = chosen[r.key] || contrastTextOn(effective[r.on]);
  /** "" for a text color means Automatic: stored as nothing. */
  const pick = (key: RoleKey, value: string) => {
    const next = { ...chosen, [key]: value };
    if (!value) delete next[key];
    setChosen(next);
    save(next, font, style);
  };
  const pickFont = (value: string) => {
    setFont(value);
    save(chosen, value, style);
  };
  /** A default choice is stored as nothing, so later default changes reach it. */
  const pickStyle = (key: string, value: string, defaultValue: string) => {
    const next = { ...style };
    if (!value || value === defaultValue) delete next[key];
    else next[key] = value;
    setStyle(next);
    save(chosen, font, next);
  };
  const reset = () => {
    setChosen({});
    setFont("");
    setStyle({});
    save({}, "", {});
  };
  const isDefault = !Object.keys(chosen).length && !font && !Object.keys(style).length;
  const problems = warnings(effective, chosen, schema.colors);

  return (
    <Stack spacing={2}>
      <Stack direction="row" alignItems="center" justifyContent="space-between">
        <Typography variant="h6">Colors &amp; fonts</Typography>
        {saving && <CircularProgress size={16} />}
      </Stack>

      {/* Each color with the text on it, and a sample of the two. */}
      {schema.colors.filter((r) => !r.on).map((role) => {
        const text = schema.colors.find((r) => r.on === role.key);
        return (
          <Box key={role.key} sx={{ border: 1, borderColor: "divider", borderRadius: 1, p: 1.5 }}>
            <Stack direction="row" spacing={1.5} alignItems="center">
              <input
                type="color"
                aria-label={role.label}
                value={effective[role.key]}
                onChange={(e) => pick(role.key, e.target.value)}
                style={{ width: 44, height: 36, border: "none", background: "none", cursor: "pointer", flexShrink: 0 }}
              />
              <Box sx={{ flex: 1 }}>
                <Typography variant="body2">
                  {role.label}
                  {!chosen[role.key] && (
                    <Typography component="span" variant="caption" color="text.secondary">
                      {" "}
                      (default)
                    </Typography>
                  )}
                </Typography>
                <Typography variant="caption" color="text.secondary">
                  {role.description}
                </Typography>
              </Box>
              <Box
                aria-hidden
                sx={{
                  width: 56,
                  height: 40,
                  flexShrink: 0,
                  borderRadius: 1,
                  border: 1,
                  borderColor: "divider",
                  bgcolor: effective[role.key],
                  color: text ? effective[text.key] : undefined,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  fontSize: 20,
                  fontWeight: 600,
                }}
              >
                Aa
              </Box>
            </Stack>
            {text && (
              <Stack direction="row" spacing={1.5} alignItems="flex-start" sx={{ mt: 1.5, pl: 0.5 }}>
                <Box
                  component="input"
                  type="color"
                  aria-label={text.label}
                  value={effective[text.key]}
                  onChange={(e: React.ChangeEvent<HTMLInputElement>) => pick(text.key, e.target.value)}
                  // A white swatch needs an edge to be seen on the page.
                  sx={{ width: 36, height: 30, p: "2px", border: 1, borderColor: "divider", borderRadius: 1, background: "none", cursor: "pointer", flexShrink: 0 }}
                />
                <Box sx={{ flex: 1 }}>
                  <Typography variant="body2">
                    {text.label}
                    {!chosen[text.key] && (
                      <Typography component="span" variant="caption" color="text.secondary">
                        {" "}
                        (Automatic)
                      </Typography>
                    )}
                  </Typography>
                  <Typography variant="caption" color="text.secondary" display="block">
                    {text.description}
                  </Typography>
                  {chosen[text.key] && (
                    <Button size="small" onClick={() => pick(text.key, "")} sx={{ px: 0, minWidth: 0 }}>
                      Use Automatic
                    </Button>
                  )}
                </Box>
              </Stack>
            )}
          </Box>
        );
      })}

      <TextField
        select
        size="small"
        label="Font"
        value={font || schema.default_font}
        onChange={(e) => pickFont(e.target.value === schema.default_font ? "" : e.target.value)}
      >
        {/* A font saved before this list existed is still offered. */}
        {[...schema.fonts, ...(font && !schema.fonts.includes(font) ? [font] : [])].map((f) => (
          <MenuItem key={f} value={f}>
            {f}
            {f === schema.default_font ? " (default)" : ""}
          </MenuItem>
        ))}
      </TextField>

      <TextField
        select
        size="small"
        label="Heading font"
        helperText="Titles, questions and headings."
        value={style.headingFont || ""}
        onChange={(e) => pickStyle("headingFont", e.target.value, "")}
        SelectProps={{ displayEmpty: true }}
        InputLabelProps={{ shrink: true }}
      >
        <MenuItem value="">Same as text (default)</MenuItem>
        {[...schema.fonts, ...(style.headingFont && !schema.fonts.includes(style.headingFont) ? [style.headingFont] : [])].map(
          (f) => (
            <MenuItem key={f} value={f}>
              {f}
            </MenuItem>
          )
        )}
      </TextField>

      {(schema.styles ?? []).filter((c) => !PLACED_ELSEWHERE.includes(c.key)).map((choice) => {
        const value = style[choice.key] || choice.default;
        return (
          <Box key={choice.key}>
            <Typography variant="body2">
              {choice.label}
              {!style[choice.key] && (
                <Typography component="span" variant="caption" color="text.secondary">
                  {" "}
                  (default)
                </Typography>
              )}
            </Typography>
            <Typography variant="caption" color="text.secondary" sx={{ display: "block", mb: 0.5 }}>
              {choice.description}
            </Typography>
            <ToggleButtonGroup
              size="small"
              exclusive
              value={value}
              onChange={(_e, v) => v && pickStyle(choice.key, v, choice.default)}
              aria-label={choice.label}
              sx={{ flexWrap: "wrap" }}
            >
              {choice.options.map((o) => (
                <ToggleButton key={o.value} value={o.value} sx={{ px: 1.25, textTransform: "none" }}>
                  {o.label}
                </ToggleButton>
              ))}
            </ToggleButtonGroup>
          </Box>
        );
      })}

      {problems.length > 0 && (
        <Alert severity="warning" sx={{ "& ul": { m: 0, pl: 2 } }}>
          <ul>
            {problems.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
        </Alert>
      )}

      {error && <Alert severity="error">{error}</Alert>}

      <Box>
        <Button size="small" onClick={reset} disabled={isDefault}>
          Reset to Roundware defaults
        </Button>
      </Box>
    </Stack>
  );
};

export default LookAndFeelPanel;
