import { Alert, Box, FormControlLabel, Stack, Switch, Typography } from "@mui/material";
import React, { useEffect, useState } from "react";
import { apiFetcher } from "../../roundwareDataProvider/tokenAuthProvider";
import { errMessage } from "./api";

/**
 * Replay and Skip beside the map's Sound button (the web app's
 * RoundwareMixerControl; ui_config_json.ui.listenTransport). Both off by
 * default. Saves as you go, like App start.
 */
interface Transport {
  includeSkipBackButton?: boolean;
  includeSkipForwardButton?: boolean;
}

interface Props {
  projectId: number;
  onSaved?: () => void;
}

const ListenTransportPanel: React.FC<Props> = ({ projectId, onSaved }) => {
  const [stored, setStored] = useState<Transport | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    apiFetcher(`/projects/${projectId}/`)
      .then(({ json }) => !cancelled && setStored({ ...((json as any)?.ui_config_json?.ui?.listenTransport ?? {}) }))
      .catch((e) => !cancelled && setError(errMessage(e)));
    return () => {
      cancelled = true;
    };
  }, [projectId]);

  if (!stored) return error ? <Alert severity="error">{error}</Alert> : null;

  const save = async (next: Transport) => {
    setStored(next);
    setError(null);
    try {
      // The current document, so a change made meanwhile elsewhere stays.
      const { json } = await apiFetcher(`/projects/${projectId}/`);
      const doc = { ...((json as any)?.ui_config_json ?? {}) };
      doc.ui = { ...(doc.ui ?? {}), listenTransport: { ...(doc.ui?.listenTransport ?? {}), ...next } };
      await apiFetcher(`/projects/${projectId}/`, {
        method: "PATCH",
        body: JSON.stringify({ ui_config_json: doc }),
      });
      onSaved?.();
    } catch (e) {
      setError(errMessage(e));
    }
  };

  return (
    <Stack spacing={1.5}>
      <Box>
        <Typography variant="h6">Listening controls</Typography>
        <Typography variant="body2" color="text.secondary">
          Buttons on either side of the map's Sound button. They work once the sound is on and leave the
          speakers alone.
        </Typography>
      </Box>

      {error && <Alert severity="error">{error}</Alert>}

      <Box>
        <FormControlLabel
          control={
            <Switch
              checked={!!stored.includeSkipBackButton}
              onChange={(e) => void save({ ...stored, includeSkipBackButton: e.target.checked })}
            />
          }
          label="Replay current recording"
        />
        <Typography variant="caption" color="text.secondary" display="block">
          Plays the most recent recording again from its start. With long recordings, consider turning on Skip
          too.
        </Typography>
      </Box>

      <Box>
        <FormControlLabel
          control={
            <Switch
              checked={!!stored.includeSkipForwardButton}
              onChange={(e) => void save({ ...stored, includeSkipForwardButton: e.target.checked })}
            />
          }
          label="Skip to next recording"
        />
        <Typography variant="caption" color="text.secondary" display="block">
          Fades out what's playing and starts the next recording right away.
        </Typography>
      </Box>
    </Stack>
  );
};

export default ListenTransportPanel;
