import { Alert, Box, FormControlLabel, Slider, Stack, Switch, Typography } from "@mui/material";
import React, { useEffect, useState } from "react";
import { apiFetcher } from "../../roundwareDataProvider/tokenAuthProvider";
import { errMessage } from "./api";
import BrandingFilesPanel from "./BrandingFilesPanel";

/**
 * The bar above the listen map (the web app's MapHeader;
 * ui_config_json.ui.mapHeader), off by default, and its image (the
 * map_header branding file), and the logo's height on the map
 * (ui.navLogoHeight, in the bar or not). Saves as you go, like App start.
 */
const LOGO_DEFAULT = 60;
interface Props {
  projectId: number;
  onSaved?: () => void;
}

const MapHeaderPanel: React.FC<Props> = ({ projectId, onSaved }) => {
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [logoHeight, setLogoHeight] = useState(LOGO_DEFAULT);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    apiFetcher(`/projects/${projectId}/`)
      .then(({ json }) => {
        if (cancelled) return;
        const ui = (json as any)?.ui_config_json?.ui;
        setEnabled(!!ui?.mapHeader?.enabled);
        if (typeof ui?.navLogoHeight === "number") setLogoHeight(ui.navLogoHeight);
      })
      .catch((e) => !cancelled && setError(errMessage(e)));
    return () => {
      cancelled = true;
    };
  }, [projectId]);

  if (enabled === null) return error ? <Alert severity="error">{error}</Alert> : null;

  const saveUi = async (change: (ui: Record<string, any>) => Record<string, any>) => {
    setError(null);
    try {
      // The current document, so a change made meanwhile elsewhere stays.
      const { json } = await apiFetcher(`/projects/${projectId}/`);
      const doc = { ...((json as any)?.ui_config_json ?? {}) };
      doc.ui = change({ ...(doc.ui ?? {}) });
      await apiFetcher(`/projects/${projectId}/`, {
        method: "PATCH",
        body: JSON.stringify({ ui_config_json: doc }),
      });
      onSaved?.();
    } catch (e) {
      setError(errMessage(e));
    }
  };

  const save = (next: boolean) => {
    setEnabled(next);
    return saveUi((ui) => ({ ...ui, mapHeader: { ...(ui.mapHeader ?? {}), enabled: next } }));
  };
  const saveLogoHeight = (h: number) =>
    saveUi((ui) => {
      if (h === LOGO_DEFAULT) delete ui.navLogoHeight;
      else ui.navLogoHeight = h;
      return ui;
    });

  return (
    <Stack spacing={1.5}>
      <Box>
        <Typography variant="h6">Header bar and logo</Typography>
        <Typography variant="body2" color="text.secondary">
          A bar above the listening map with the logo, the app title and the Help and Info buttons, instead of
          them floating on the map. The map is that much shorter.
        </Typography>
      </Box>

      {error && <Alert severity="error">{error}</Alert>}

      <Box>
        <FormControlLabel
          control={<Switch checked={enabled} onChange={(e) => void save(e.target.checked)} />}
          label="Show a header bar on the map"
        />
        <Typography variant="caption" color="text.secondary" display="block">
          64 pixels tall, in the Brand color unless you add an image below. A logo taller than the bar hangs
          below it, over the map.
        </Typography>
      </Box>

      <Box sx={{ maxWidth: 360 }}>
        <Typography variant="body2" gutterBottom>
          Logo height on the map — {logoHeight} px
        </Typography>
        <Slider
          value={logoHeight}
          min={24}
          max={160}
          step={2}
          onChange={(_e, v) => setLogoHeight(v as number)}
          onChangeCommitted={(_e, v) => void saveLogoHeight(v as number)}
          aria-label="Logo height on the map"
        />
        <Typography variant="caption" color="text.secondary" display="block">
          In the header bar or floating on the map. {LOGO_DEFAULT} px unless you change it.
        </Typography>
      </Box>

      {enabled && <BrandingFilesPanel projectId={projectId} onSaved={onSaved} only={["map_header"]} />}
    </Stack>
  );
};

export default MapHeaderPanel;
