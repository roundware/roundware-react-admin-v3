import React, { useEffect, useRef, useState } from "react";
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  CircularProgress,
  FormControlLabel,
  InputAdornment,
  Link,
  Stack,
  Switch,
  TextField,
  Typography,
} from "@mui/material";
import PublicIcon from "@mui/icons-material/Public";
import { apiFetcher } from "../../roundwareDataProvider/tokenAuthProvider";
import {
  DeploymentState,
  SubdomainCheck,
  checkSubdomain,
  deployProject,
  errMessage,
  getDeployment,
  undeployProject,
} from "./api";
import HelpLink from "../../components/common/HelpLink";

interface Props {
  projectId: number;
  onChange?: () => void;
}

type SiteKey = "test_site_enabled" | "live_site_enabled" | "test_site_shows_unreleased";

/**
 * Each site on or off, keeping the address (server docs/021): the test site
 * off shows "not available", the live site off "back soon". The preview
 * here, and Test App, work either way. Saved at once; switching the live
 * site off shows within 5 minutes (browsers keep its settings that long),
 * anything else at once.
 */
const SiteSwitches: React.FC<{ projectId: number; deployed: boolean; onError: (m: string) => void }> = ({
  projectId,
  deployed,
  onError,
}) => {
  const [sites, setSites] = useState<Record<SiteKey, boolean> | null>(null);
  useEffect(() => {
    apiFetcher(`/projects/${projectId}/`)
      .then(({ json }) =>
        setSites({
          test_site_enabled: json.test_site_enabled !== false,
          live_site_enabled: json.live_site_enabled !== false,
          test_site_shows_unreleased: json.test_site_shows_unreleased === true,
        })
      )
      .catch((e) => onError(errMessage(e)));
  }, [projectId]);

  const set = async (key: SiteKey, on: boolean) => {
    const before = sites;
    setSites((s) => (s ? { ...s, [key]: on } : s));
    try {
      await apiFetcher(`/projects/${projectId}/`, {
        method: "PATCH",
        body: JSON.stringify({ [key]: on }),
      });
    } catch (e) {
      setSites(before);
      onError(errMessage(e));
    }
  };

  if (!sites) return null;
  const row = (key: SiteKey, label: string, help: string) => (
    <Box>
      <FormControlLabel
        control={<Switch checked={sites[key]} onChange={(e) => set(key, e.target.checked)} />}
        label={label}
      />
      <Typography variant="caption" color="text.secondary" display="block" sx={{ ml: 6, mt: -0.5 }}>
        {help}
      </Typography>
    </Box>
  );
  return (
    <Stack spacing={1} sx={{ mb: 2 }}>
      {deployed && row(
        "live_site_enabled",
        sites.live_site_enabled ? "Live site on" : "Live site off",
        sites.live_site_enabled
          ? "Participants can open it. Off, its address shows \"Back soon\" within 5 minutes — kept for this project."
          : "Its address shows \"Back soon\". Turn it on to bring the site back as it was."
      )}
      {deployed && row(
        "test_site_enabled",
        sites.test_site_enabled ? "Test site on" : "Test site off",
        sites.test_site_enabled
          ? "Anyone with its link can open it. Off, it shows \"Not available\"; the preview here and Test App still work."
          : "Its address shows \"Not available\". The preview here and Test App still work."
      )}
      {/* Also before publishing: the preview here is the test site (server
          docs/021). Off by default; the live site never shows them. */}
      {row(
        "test_site_shows_unreleased",
        sites.test_site_shows_unreleased
          ? "Test site shows unreleased content"
          : "Test site shows released content only",
        sites.test_site_shows_unreleased
          ? "Held contributions and inactive speakers play on the test site and in the preview here, to try them before releasing them. The live site never shows them. Anyone with the test site's link can see and hear held recordings, including ones waiting for moderation."
          : "The test site shows what the live site would. On, it also shows held contributions and inactive speakers, to try them before releasing them."
      )}
    </Stack>
  );
};

const DeployCard: React.FC<Props> = ({ projectId, onChange }) => {
  const [state, setState] = useState<DeploymentState | null>(null);
  const [subdomain, setSubdomain] = useState("");
  const [check, setCheck] = useState<SubdomainCheck | null>(null);
  const [checking, setChecking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const debounce = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Load current deployment state
  useEffect(() => {
    let cancelled = false;
    getDeployment(projectId).then((s) => {
      if (cancelled) return;
      setState(s);
      if (s.subdomain) setSubdomain(s.subdomain);
    });
    return () => {
      cancelled = true;
    };
  }, [projectId]);

  // Debounced availability check
  useEffect(() => {
    if (debounce.current) clearTimeout(debounce.current);
    const value = subdomain.trim().toLowerCase();
    setCheck(null);
    if (!value || value === state?.subdomain) return;
    setChecking(true);
    debounce.current = setTimeout(async () => {
      try {
        setCheck(await checkSubdomain(value));
      } catch {
        setCheck(null);
      } finally {
        setChecking(false);
      }
    }, 400);
    return () => {
      if (debounce.current) clearTimeout(debounce.current);
    };
  }, [subdomain, state?.subdomain]);

  const value = subdomain.trim().toLowerCase();
  const baseDomain = state?.base_domain ?? "roundware.app";
  const isCurrent = state?.deployed && value === state.subdomain;
  const canDeploy = !!value && !checking && (isCurrent || check?.available === true);

  const handleDeploy = async () => {
    setBusy(true);
    setError(null);
    try {
      const s = await deployProject(projectId, value);
      setState(s);
      setCheck(null);
      onChange?.();
    } catch (e) {
      setError(errMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const handleUnpublish = async () => {
    setBusy(true);
    setError(null);
    try {
      await undeployProject(projectId);
      setState((prev) => ({
        deployed: false,
        subdomain: null,
        hostname: null,
        url: null,
        test_url: null,
        base_domain: prev?.base_domain ?? baseDomain,
      }));
      onChange?.();
    } catch (e) {
      setError(errMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const reasonText: Record<string, string> = {
    taken: "That subdomain is already taken.",
    reserved: value.endsWith("-dev")
      ? "Addresses ending in -dev are kept for test sites."
      : "That subdomain is reserved.",
    invalid_format: "Use 3–59 lowercase letters, numbers, or hyphens.",
  };

  return (
    <Card sx={{ mb: 3 }}>
      <CardContent>
        <Stack direction="row" alignItems="center" spacing={1} sx={{ mb: 2 }}>
          <PublicIcon color="primary" />
          <Typography variant="h6">Web address</Typography>
          <HelpLink page="testAndLive" />
          {state?.deployed ? (
            <Chip label="Published" color="success" size="small" />
          ) : (
            <Chip label="Not published" size="small" />
          )}
        </Stack>

        {/* Two addresses: the live site, frozen at "Update live site", and
            the test site, showing every save (server docs/021). */}
        {state?.deployed ? (
          <Alert severity="success" sx={{ mb: 2 }}>
            <Typography variant="body2">
              Live site:{" "}
              <Link href={state.url ?? `https://${state.hostname}`} target="_blank" rel="noopener">
                <strong>{state.hostname}</strong>
              </Link>
            </Typography>
            {state.test_url && (
              <Typography variant="body2">
                Test site:{" "}
                <Link href={state.test_url} target="_blank" rel="noopener">
                  <strong>{state.test_url.replace(/^https?:\/\//, "")}</strong>
                </Link>
              </Typography>
            )}
            <Typography variant="caption" color="text.secondary">
              Search engines are kept away from the test site. The live site can
              take up to 5 minutes to show an update.
            </Typography>
          </Alert>
        ) : (
          <Alert severity="info" sx={{ mb: 2 }}>
            Publishing gives the project two addresses: a live site for
            participants, and a test site that shows your changes as you make
            them, until you put them live.
          </Alert>
        )}

        {error && (
          <Alert severity="error" sx={{ mb: 2 }}>
            {error}
          </Alert>
        )}

        <SiteSwitches projectId={projectId} deployed={!!state?.deployed} onError={setError} />

        <TextField
          label="Subdomain"
          value={subdomain}
          onChange={(e) => setSubdomain(e.target.value)}
          fullWidth
          size="small"
          placeholder="my-tour"
          // The address loads after the field: without this the label sat
          // over it.
          InputLabelProps={{ shrink: true }}
          InputProps={{
            endAdornment: (
              <InputAdornment position="end">.{baseDomain}</InputAdornment>
            ),
          }}
          helperText={
            checking
              ? "Checking availability…"
              : isCurrent
                ? "Current address"
                : check
                  ? check.available
                    ? "Available"
                    : reasonText[check.reason ?? ""] ?? "Unavailable"
                  : "Choose your public web address"
          }
          error={check ? !check.available : false}
          color={check?.available ? "success" : undefined}
        />

        <Box sx={{ mt: 2, display: "flex", gap: 1 }}>
          {/* No "Re-deploy": publishing again changes nothing. */}
          {!isCurrent && (
            <Button
              variant="contained"
              disabled={!canDeploy || busy}
              onClick={handleDeploy}
              startIcon={busy ? <CircularProgress size={16} /> : undefined}
            >
              {state?.deployed ? "Change address" : "Publish"}
            </Button>
          )}
          {state?.deployed && (
            <Button color="error" variant="outlined" disabled={busy} onClick={handleUnpublish}>
              Unpublish
            </Button>
          )}
        </Box>
        {state?.deployed && (
          <Typography variant="caption" color="text.secondary" display="block" sx={{ mt: 1 }}>
            Unpublishing takes both sites down and gives up the address — another
            project could take it. To take a site down and keep the address, switch it
            off above.
          </Typography>
        )}
      </CardContent>
    </Card>
  );
};

export default DeployCard;
