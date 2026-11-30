import ExpandMoreIcon from "@mui/icons-material/ExpandMore";
import {
  Accordion,
  AccordionDetails,
  AccordionSummary,
  Alert,
  Box,
  Button,
  CircularProgress,
  FormControlLabel,
  Grid,
  Slider,
  Stack,
  Switch,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
} from "@mui/material";
import { GoogleMap, MarkerF, useJsApiLoader } from "@react-google-maps/api";
import { useProjects } from "context/ProjectsContext";
import { merge } from "lodash";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useProjectPalette } from "../../hooks/useProjectPalette";
import { ISpeaker } from "../../types/speaker";
import { polygonToGoogleMapPaths } from "../../utilities";
import webAppDefaults from "../../config/webAppDefaults.json";
import webAppMapStyle from "../../config/webAppMapStyle.json";
import { apiFetcher } from "../../roundwareDataProvider/tokenAuthProvider";
import {
  createImageOverlay,
  MapOverlayPlacement,
} from "../../utilities/mapOverlayGeometry";
import { mapLibraries, mapsApiVersion } from "../../utils";
import { errMessage, getBranding } from "./api";
import BrandingFilesPanel from "./BrandingFilesPanel";
import SpeakerMapLayer from "./SpeakerMapLayer";
import SpeakerStylesEditor, { StateOverrides } from "./SpeakerStylesEditor";
import { StateName } from "./speakerStates";

/**
 * One map for everything about how the listen map looks: whether speakers
 * are drawn and how they look in each state (SpeakerStylesEditor), the
 * Google Maps style, and the placement of the project's overlay image.
 *
 * It draws with the web app's own geometry (utilities/mapOverlayGeometry.ts,
 * a twin of the app's copy) and the web app's built-in style (vendored as
 * webAppMapStyle.json), so what an author arranges here is what participants
 * see. All are ordinary project config — `map.speakerDisplay`,
 * `map.speakerStateStyles`, `map.mapOverlay`, `map.listenMapOverlayDisplay`,
 * `map.googleMapsStyle` and the contribution markers' `map.assetMarkerSize`,
 * `map.assetMarkerAnchor` and `map.clusterShowCount` in ui_config_json —
 * so the Advanced configuration panel shows the same values.
 *
 * It saves as you go, like the rest of the page, a moment after the last
 * change (2026-10-16). It used to wait for Save map, so that the dozens of
 * positions an overlay passes through while dragged never reached a live
 * project; since the test and live sites (server docs/021) a save reaches
 * only the test site until Update live site, so that reason went, and a
 * change left unsaved was lost on leaving the page.
 */

interface Props {
  projectId: number;
  onSaved?: () => void;
  /**
   * Bumped by the page whenever branding is saved, uploads included. The
   * overlay image is uploaded in another panel; without this the editor only
   * learned of it on a page reload, so its overlay controls stayed hidden
   * after the first upload.
   */
  brandingVersion?: number;
}

interface OverlayConfig {
  latitude: number | null;
  longitude: number | null;
  widthMeters: number;
  rotation: number;
  opacity: number;
}

const DEFAULT_MAP = (webAppDefaults as { defaults: { map: Record<string, any> } })
  .defaults.map;
const DEFAULT_OVERLAY: OverlayConfig = DEFAULT_MAP.mapOverlay;
// The #55 app's style: the app's default until 2026-10-16, now a preset.
// With none set the app shows Google's standard map.
const MINIMAL_STYLE = (webAppMapStyle as { style: google.maps.MapTypeStyle[] }).style;

const containerStyle = { width: "100%", height: "480px" };

type SpeakerDisplay = "polygons" | "images" | "none";
const SPEAKER_DISPLAYS: { value: SpeakerDisplay; label: string; help: string }[] = [
  { value: "polygons", label: "Shapes", help: "Each speaker's area, in its colors." },
  {
    value: "images",
    label: "Image",
    help: "An image centered on each speaker and sized to its shape — a speaker icon, or your own.",
  },
  { value: "none", label: "Hidden", help: "Speakers play, but aren't drawn." },
];
const DEFAULT_SPEAKER_DISPLAY: SpeakerDisplay = DEFAULT_MAP.speakerDisplay ?? "polygons";

// Contributions: the project's own marker and cluster images (branding files,
// server docs/041), and how the app draws them. Only what differs from the
// app's defaults is stored.
type MarkerAnchor = "center" | "bottom";
interface MarkerConfig {
  assetMarkerSize: number;
  assetMarkerAnchor: MarkerAnchor;
  clusterShowCount: boolean;
}
const DEFAULT_MARKERS: MarkerConfig = {
  assetMarkerSize: DEFAULT_MAP.assetMarkerSize ?? 40,
  assetMarkerAnchor: DEFAULT_MAP.assetMarkerAnchor ?? "center",
  clusterShowCount: DEFAULT_MAP.clusterShowCount ?? true,
};
const MARKER_SLOTS = ["marker_image", "marker_playing_image", "cluster_images"];

/** Parse the style box. Empty means "use the built-in". */
const parseStyle = (
  text: string
): { style: google.maps.MapTypeStyle[] | null; error: string | null } => {
  if (!text.trim()) return { style: null, error: null };
  try {
    const parsed = JSON.parse(text);
    if (!Array.isArray(parsed)) {
      return { style: null, error: "A map style is a JSON array of rules." };
    }
    return { style: parsed, error: null };
  } catch (e) {
    return { style: null, error: `Not valid JSON: ${(e as Error).message}` };
  }
};

const MapAppearanceEditor: React.FC<Props> = ({ projectId, onSaved, brandingVersion }) => {
  const { selectedProject } = useProjects();
  const { isLoaded } = useJsApiLoader({
    id: "google-map-script",
    version: mapsApiVersion,
    googleMapsApiKey: import.meta.env.VITE_GOOGLE_MAPS_API_KEY!,
    libraries: mapLibraries,
  });

  const projectCenter = useMemo(
    () => ({
      lat: selectedProject?.latitude ?? 0,
      lng: selectedProject?.longitude ?? 0,
    }),
    [selectedProject?.latitude, selectedProject?.longitude]
  );

  const [loaded, setLoaded] = useState(false);
  const [overlayUrl, setOverlayUrl] = useState<string | null>(null);
  // Drawn on the map as the app will draw them, with the project's speaker
  // image and its map config (defaults merged with its overrides).
  const [speakers, setSpeakers] = useState<ISpeaker[]>([]);
  const [speakerImageUrl, setSpeakerImageUrl] = useState<string | null>(null);
  const [mapConfig, setMapConfig] = useState<Record<string, any>>(DEFAULT_MAP);
  const palette = useProjectPalette(projectId);
  const [enabled, setEnabled] = useState(false);
  const [speakerDisplay, setSpeakerDisplay] = useState<SpeakerDisplay>(DEFAULT_SPEAKER_DISPLAY);
  const [center, setCenter] = useState(projectCenter);
  const [widthMeters, setWidthMeters] = useState(DEFAULT_OVERLAY.widthMeters);
  const [rotation, setRotation] = useState(DEFAULT_OVERLAY.rotation);
  const [opacity, setOpacity] = useState(DEFAULT_OVERLAY.opacity);
  const [styleText, setStyleText] = useState("");
  // The project's own speaker state styles (only what differs from the
  // app's), and the state the map draws every speaker in.
  const [stateOverrides, setStateOverrides] = useState<StateOverrides>({});
  const [markers, setMarkers] = useState<MarkerConfig>(DEFAULT_MARKERS);
  const [hasMarkerImages, setHasMarkerImages] = useState(false);
  const [previewState, setPreviewState] = useState<StateName>("idle");
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedNote, setSavedNote] = useState<string | null>(null);

  const { style: parsedStyle, error: styleError } = parseStyle(styleText);

  // What is on disk, so "Revert" has something to go back to.
  const savedRef = useRef<{
    speakerDisplay: SpeakerDisplay;
    enabled: boolean;
    overlay: OverlayConfig;
    styleText: string;
    stateOverrides: StateOverrides;
    markers: MarkerConfig;
  } | null>(null);

  const applySaved = useCallback(
    (s: NonNullable<typeof savedRef.current>) => {
      setSpeakerDisplay(s.speakerDisplay);
      setEnabled(s.enabled);
      setCenter(
        typeof s.overlay.latitude === "number" && typeof s.overlay.longitude === "number"
          ? { lat: s.overlay.latitude, lng: s.overlay.longitude }
          : projectCenter
      );
      setWidthMeters(s.overlay.widthMeters);
      setRotation(s.overlay.rotation);
      setOpacity(s.overlay.opacity);
      setStyleText(s.styleText);
      setStateOverrides(s.stateOverrides);
      setMarkers(s.markers);
      setDirty(false);
    },
    [projectCenter]
  );

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      apiFetcher(`/projects/${projectId}/`),
      getBranding(projectId),
      apiFetcher(`/speakers/?project_id=${projectId}`).catch(() => ({ json: [] })),
    ])
      .then(([{ json: project }, branding, { json: speakerRows }]) => {
        if (cancelled) return;
        const map = (project?.ui_config_json?.map ?? {}) as Record<string, any>;
        setMapConfig(merge({}, DEFAULT_MAP, map));
        const rows = (Array.isArray(speakerRows) ? speakerRows : speakerRows?.results ?? []) as ISpeaker[];
        // The app plays and draws active speakers only.
        setSpeakers(rows.filter((s) => s.is_active !== false));
        setSpeakerImageUrl(branding.files?.speaker_image?.urls?.[0] ?? null);
        setHasMarkerImages(MARKER_SLOTS.some((k) => branding.files?.[k]?.urls?.length));
        const overlay: OverlayConfig = { ...DEFAULT_OVERLAY, ...(map.mapOverlay ?? {}) };
        const saved = {
          speakerDisplay: (map.speakerDisplay ?? DEFAULT_SPEAKER_DISPLAY) as SpeakerDisplay,
          enabled: Boolean(map.listenMapOverlayDisplay ?? DEFAULT_MAP.listenMapOverlayDisplay),
          overlay,
          styleText: Array.isArray(map.googleMapsStyle)
            ? JSON.stringify(map.googleMapsStyle, null, 2)
            : "",
          stateOverrides: (map.speakerStateStyles ?? {}) as StateOverrides,
          markers: {
            assetMarkerSize: map.assetMarkerSize ?? DEFAULT_MARKERS.assetMarkerSize,
            assetMarkerAnchor: map.assetMarkerAnchor ?? DEFAULT_MARKERS.assetMarkerAnchor,
            clusterShowCount: map.clusterShowCount ?? DEFAULT_MARKERS.clusterShowCount,
          },
        };
        savedRef.current = saved;
        applySaved(saved);
        setOverlayUrl(branding.files?.map_overlay?.urls?.[0] ?? null);
        setLoaded(true);
      })
      .catch((e) => !cancelled && setError(errMessage(e)));
    return () => {
      cancelled = true;
    };
  }, [projectId, applySaved]);

  // Re-read just the images after a branding save — not the placement, which
  // may hold unsaved edits. The first load above already has them.
  const firstBrandingVersion = useRef(brandingVersion);
  useEffect(() => {
    if (brandingVersion === firstBrandingVersion.current) return;
    let cancelled = false;
    getBranding(projectId)
      .then((branding) => {
        if (cancelled) return;
        setOverlayUrl(branding.files?.map_overlay?.urls?.[0] ?? null);
        setSpeakerImageUrl(branding.files?.speaker_image?.urls?.[0] ?? null);
        setHasMarkerImages(MARKER_SLOTS.some((k) => branding.files?.[k]?.urls?.length));
      })
      .catch(() => undefined); // Keeps the image it had; a reload will catch up.
    return () => {
      cancelled = true;
    };
  }, [projectId, brandingVersion]);

  // ---- The overlay, drawn with the web app's geometry ----------------------
  const [map, setMap] = useState<google.maps.Map | null>(null);
  const overlayRef = useRef<ReturnType<typeof createImageOverlay> | null>(null);
  const placement: MapOverlayPlacement = { center, widthMeters, rotation, opacity };

  useEffect(() => {
    if (!map || !overlayUrl) return;
    const overlay = createImageOverlay(overlayUrl, placement);
    overlay.setMap(map);
    overlayRef.current = overlay;
    return () => {
      overlay.setMap(null);
      overlayRef.current = null;
    };
    // Rebuilt only when the map or image changes; placement updates in place.
  }, [map, overlayUrl]);

  useEffect(() => {
    overlayRef.current?.setPlacement(placement);
  }, [center.lat, center.lng, widthMeters, rotation, opacity]);

  // Open on the speakers when there are any: a speaker is often far larger
  // than the zoom-18 view around the project location, which then showed
  // only a tint. Once, so it doesn't move while the overlay is placed.
  const fitted = useRef(false);
  useEffect(() => {
    if (!map || fitted.current || !speakers.length) return;
    const bounds = new google.maps.LatLngBounds();
    speakers.forEach((s) => s.shape && !s.is_global && polygonToGoogleMapPaths(s.shape as any).forEach((p) => bounds.extend(p)));
    if (overlayUrl) bounds.extend(center);
    if (!bounds.isEmpty()) map.fitBounds(bounds, 24);
    fitted.current = true;
  }, [map, speakers]);

  // The map draws the unsaved state styles: the built-ins with the project's
  // changes over them.
  const previewConfig = useMemo(
    () => ({
      ...mapConfig,
      speakerStateStyles: merge({}, DEFAULT_MAP.speakerStateStyles, stateOverrides),
    }),
    [mapConfig, stateOverrides]
  );

  // Each change bumps this; a save that finishes after a newer change
  // leaves the editor dirty, so the newer one is saved too.
  const version = useRef(0);
  const touch = <T,>(setter: (v: T) => void) => (v: T) => {
    setter(v);
    version.current += 1;
    setDirty(true);
    setSavedNote(null);
  };

  // ---- Save -----------------------------------------------------------------
  const save = async () => {
    if (styleError) return;
    const savingVersion = version.current;
    setSaving(true);
    setError(null);
    try {
      // Merge into the *current* document rather than the one loaded at mount,
      // so a change made meanwhile in Advanced configuration is not clobbered.
      const { json: project } = await apiFetcher(`/projects/${projectId}/`);
      const doc = { ...(project?.ui_config_json ?? {}) } as Record<string, any>;
      const mapSection = { ...(doc.map ?? {}) };
      // Stored only when it differs from the app's default.
      if (speakerDisplay === DEFAULT_SPEAKER_DISPLAY) delete mapSection.speakerDisplay;
      else mapSection.speakerDisplay = speakerDisplay;
      mapSection.listenMapOverlayDisplay = enabled;
      mapSection.mapOverlay = {
        latitude: center.lat,
        longitude: center.lng,
        widthMeters,
        rotation,
        opacity,
      };
      if (parsedStyle) mapSection.googleMapsStyle = parsedStyle;
      else delete mapSection.googleMapsStyle; // Google's standard map
      // Only what differs from the app's built-in styles.
      if (Object.keys(stateOverrides).length) mapSection.speakerStateStyles = stateOverrides;
      else delete mapSection.speakerStateStyles;
      (Object.keys(DEFAULT_MARKERS) as (keyof MarkerConfig)[]).forEach((k) => {
        if (markers[k] === DEFAULT_MARKERS[k]) delete mapSection[k];
        else mapSection[k] = markers[k];
      });
      doc.map = mapSection;

      await apiFetcher(`/projects/${projectId}/`, {
        method: "PATCH",
        body: JSON.stringify({ ui_config_json: doc }),
      });

      savedRef.current = {
        speakerDisplay,
        enabled,
        overlay: mapSection.mapOverlay,
        styleText,
        stateOverrides,
        markers,
      };
      if (version.current === savingVersion) setDirty(false);
      setMapConfig(merge({}, DEFAULT_MAP, mapSection));
      setSavedNote("Saved: on the test site now, on the live site after Update live site.");
      onSaved?.();
    } catch (e) {
      setError(errMessage(e));
    } finally {
      setSaving(false);
    }
  };

  // ---- Saving as you go ----------------------------------------------------
  // One save at a time, a moment after the last change; a change still
  // waiting is saved on leaving the page.
  const saveRef = useRef(save);
  saveRef.current = save;
  const queue = useRef<Promise<void>>(Promise.resolve());
  const requestSave = useCallback(() => {
    queue.current = queue.current.then(() => saveRef.current());
  }, []);
  const pending = useRef(false);
  pending.current = dirty && !styleError;
  useEffect(() => {
    if (!dirty || styleError) return;
    const t = setTimeout(requestSave, 800);
    return () => clearTimeout(t);
  }, [dirty, styleError, speakerDisplay, enabled, center, widthMeters, rotation, opacity, styleText, stateOverrides, markers, requestSave]);
  useEffect(() => () => {
    if (pending.current) requestSave();
  }, [requestSave]);
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  if (error && !loaded) {
    return <Alert severity="error">{error}</Alert>;
  }
  if (!loaded || !isLoaded) {
    return (
      <Box sx={{ display: "flex", justifyContent: "center", p: 4 }}>
        <CircularProgress size={24} />
      </Box>
    );
  }

  const status = saving
    ? "Saving…"
    : dirty
      ? styleError
        ? "Fix the map style to save"
        : "Saving soon…"
      : savedNote
        ? "Saved"
        : "Changes save as you go";

  const section = (title: string, summary: string, body: React.ReactNode, open = false) => (
    <Accordion defaultExpanded={open} disableGutters variant="outlined">
      <AccordionSummary expandIcon={<ExpandMoreIcon />}>
        <Box>
          <Typography variant="subtitle2">{title}</Typography>
          <Typography variant="caption" color="text.secondary">
            {summary}
          </Typography>
        </Box>
      </AccordionSummary>
      <AccordionDetails>{body}</AccordionDetails>
    </Accordion>
  );

  return (
    <Stack spacing={2}>
      <Stack direction="row" alignItems="flex-start" justifyContent="space-between" spacing={2}>
        <Box>
          <Typography variant="h6">Map appearance</Typography>
          <Typography variant="body2" color="text.secondary">
            How speakers and contributions are shown, and the map style and
            overlay image participants see on the listen map. The style also applies to the
            location picker when recording.
          </Typography>
        </Box>
        <Typography
          variant="body2"
          color={dirty && styleError ? "error" : "text.secondary"}
          sx={{ whiteSpace: "nowrap", pt: 0.5 }}
          title={savedNote ?? undefined}
        >
          {status}
        </Typography>
      </Stack>

      {error && <Alert severity="error">{error}</Alert>}

      <Grid container spacing={2}>
        {/* The map stays in view while the controls beside it scroll. */}
        <Grid size={{ xs: 12, md: 7 }}>
          <Box sx={{ position: { md: "sticky" }, top: { md: 80 } }}>
            <GoogleMap
              mapContainerStyle={containerStyle}
              center={projectCenter}
              zoom={18}
              onLoad={setMap}
              onUnmount={() => setMap(null)}
              options={{
                styles: parsedStyle ?? [],
                streetViewControl: false,
                mapTypeControl: false,
                fullscreenControl: true,
              }}
            >
              {palette && (
                <SpeakerMapLayer
                  speakers={speakers}
                  display={speakerDisplay}
                  mapConfig={previewConfig}
                  state={speakerDisplay === "polygons" ? previewState : "idle"}
                  palette={palette}
                  imageUrl={speakerImageUrl}
                />
              )}
              {overlayUrl && (
                <MarkerF
                  position={center}
                  draggable
                  title="Drag to move the overlay"
                  onDrag={(e) => {
                    const p = e.latLng;
                    if (p) touch(setCenter)({ lat: p.lat(), lng: p.lng() });
                  }}
                />
              )}
            </GoogleMap>
          </Box>
        </Grid>

        <Grid size={{ xs: 12, md: 5 }}>
          <Stack spacing={1}>
            {section(
              "Speakers",
              SPEAKER_DISPLAYS.find((d) => d.value === speakerDisplay)?.label ?? "",
              <Stack spacing={2.5}>
                <Box>
                  <ToggleButtonGroup
                    exclusive
                    size="small"
                    value={speakerDisplay}
                    onChange={(_e, v: SpeakerDisplay | null) => v && touch(setSpeakerDisplay)(v)}
                  >
                    {SPEAKER_DISPLAYS.map((d) => (
                      <ToggleButton key={d.value} value={d.value} sx={{ px: 2 }}>
                        {d.label}
                      </ToggleButton>
                    ))}
                  </ToggleButtonGroup>
                  <Typography variant="caption" color="text.secondary" display="block" sx={{ mt: 0.5 }}>
                    {SPEAKER_DISPLAYS.find((d) => d.value === speakerDisplay)?.help}
                  </Typography>
                  {/* The image is a branding file: uploading saves it at once. */}
                  {speakerDisplay === "images" && (
                    <Box sx={{ mt: 1.5 }}>
                      <BrandingFilesPanel projectId={projectId} only={["speaker_image"]} onSaved={onSaved} />
                    </Box>
                  )}
                </Box>
                {speakerDisplay === "polygons" && palette && (
                  <SpeakerStylesEditor
                    recordingMethod={selectedProject?.recording_method}
                    selected={previewState}
                    onSelect={setPreviewState}
                    defaults={DEFAULT_MAP.speakerStateStyles}
                    base={DEFAULT_MAP.speakerDisplayDefaults}
                    overrides={stateOverrides}
                    onChange={touch(setStateOverrides)}
                    palette={palette}
                  />
                )}
              </Stack>,
              true
            )}

            {section(
              "Contributions",
              hasMarkerImages ? "Your own images" : "Pins and numbered circles",
              <Stack spacing={2}>
                <Typography variant="body2" color="text.secondary">
                  Upload your own images to draw contributions and groups of
                  them on the listen map. Without them, the app draws pins and
                  numbered circles. Uploading saves at once.
                </Typography>
                <BrandingFilesPanel projectId={projectId} only={MARKER_SLOTS} onSaved={onSaved} />
                <Box>
                  <Typography variant="caption" color="text.secondary">
                    Marker size: {markers.assetMarkerSize} px tall. Groups are drawn from a
                    little smaller to nearly twice this size.
                  </Typography>
                  <Slider
                    value={markers.assetMarkerSize}
                    min={16}
                    max={120}
                    step={1}
                    onChange={(_e, v) => touch(setMarkers)({ ...markers, assetMarkerSize: v as number })}
                  />
                </Box>
                <Box>
                  <Typography variant="caption" color="text.secondary" display="block" sx={{ mb: 0.5 }}>
                    Where the marker sits on the spot
                  </Typography>
                  <ToggleButtonGroup
                    exclusive
                    size="small"
                    value={markers.assetMarkerAnchor}
                    onChange={(_e, v: MarkerAnchor | null) => v && touch(setMarkers)({ ...markers, assetMarkerAnchor: v })}
                  >
                    <ToggleButton value="center" sx={{ px: 2 }}>Centered</ToggleButton>
                    <ToggleButton value="bottom" sx={{ px: 2 }}>Bottom edge</ToggleButton>
                  </ToggleButtonGroup>
                  <Typography variant="caption" color="text.secondary" display="block" sx={{ mt: 0.5 }}>
                    Centered for a round mark or a glow; bottom edge for a pin.
                  </Typography>
                </Box>
                <FormControlLabel
                  control={
                    <Switch
                      checked={markers.clusterShowCount}
                      onChange={(e) => touch(setMarkers)({ ...markers, clusterShowCount: e.target.checked })}
                    />
                  }
                  label="Show the count on each group"
                />
                <Typography variant="caption" color="text.secondary">
                  The size and position apply to your own marker images only.
                  The count shows on the built-in circles and on yours.
                </Typography>
              </Stack>
            )}

            {section(
              "Overlay image",
              overlayUrl ? (enabled ? "Shown to participants" : "Hidden from participants") : "None uploaded",
              overlayUrl ? (
                <Stack spacing={2}>
                  <FormControlLabel
                    control={<Switch checked={enabled} onChange={(e) => touch(setEnabled)(e.target.checked)} />}
                    label={enabled ? "Shown to participants" : "Hidden from participants"}
                  />
                  <Typography variant="body2" color="text.secondary">
                    Drag the pin to move it. It is drawn here exactly as the app
                    draws it, whether or not it is shown to participants yet.
                  </Typography>
                  <Box>
                    <Typography variant="caption" color="text.secondary">
                      Width on the ground — {Math.round(widthMeters)} m
                    </Typography>
                    <Slider value={widthMeters} min={5} max={1000} step={1} onChange={(_e, v) => touch(setWidthMeters)(v as number)} />
                  </Box>
                  <Box>
                    <Typography variant="caption" color="text.secondary">
                      Rotation — {Math.round(rotation)}°
                    </Typography>
                    <Slider value={rotation} min={-180} max={180} step={0.5} marks={[{ value: 0 }]} onChange={(_e, v) => touch(setRotation)(v as number)} />
                  </Box>
                  <Box>
                    <Typography variant="caption" color="text.secondary">
                      Opacity — {Math.round(opacity * 100)}%
                    </Typography>
                    <Slider value={opacity} min={0.05} max={1} step={0.05} onChange={(_e, v) => touch(setOpacity)(v as number)} />
                  </Box>
                  <Stack direction="row" spacing={1}>
                    <Button
                      size="small"
                      onClick={() => {
                        const c = map?.getCenter();
                        if (c) touch(setCenter)({ lat: c.lat(), lng: c.lng() });
                      }}
                    >
                      Move to map center
                    </Button>
                    <Button size="small" onClick={() => touch(setCenter)(projectCenter)}>
                      Project location
                    </Button>
                  </Stack>
                </Stack>
              ) : (
                <Alert severity="info">
                  Upload a <strong>Map overlay</strong> image in the Images &amp; Audio tab to place one here.
                </Alert>
              )
            )}

            {section(
              "Map style",
              parsedStyle
                ? JSON.stringify(parsedStyle) === JSON.stringify(MINIMAL_STYLE)
                  ? "Minimal"
                  : "Custom"
                : "Google's standard map",
              <Stack spacing={1}>
                <Stack direction="row" spacing={1}>
                  <Button size="small" variant={styleText ? "text" : "outlined"} onClick={() => touch(setStyleText)("")}>
                    Google standard
                  </Button>
                  <Button size="small" onClick={() => touch(setStyleText)(JSON.stringify(MINIMAL_STYLE, null, 2))}>
                    Minimal
                  </Button>
                </Stack>
                <TextField
                  value={styleText}
                  onChange={(e) => touch(setStyleText)(e.target.value)}
                  placeholder="Empty shows Google's standard map. Paste a style array from mapstyle.withgoogle.com or snazzymaps.com to use your own."
                  multiline
                  minRows={4}
                  maxRows={14}
                  fullWidth
                  size="small"
                  error={Boolean(styleError)}
                  helperText={
                    styleError ??
                    (parsedStyle
                      ? `Custom style, ${parsedStyle.length} rule${parsedStyle.length === 1 ? "" : "s"} — previewing on the map.`
                      : "Google's standard map. Minimal is the sparse style projects used by default until October 2026.")
                  }
                  sx={{ "& textarea": { fontFamily: "monospace", fontSize: 12 } }}
                />
              </Stack>
            )}
          </Stack>
        </Grid>
      </Grid>
    </Stack>
  );
};

export default MapAppearanceEditor;
