// ---------------------------------------------------------------------------
// Step 6 — Speakers (optional)
// ---------------------------------------------------------------------------
import React from "react";
import {
  Box,
  Button,
  Card,
  CardContent,
  FormControlLabel,
  Grid,
  IconButton,
  Switch,
  TextField,
  Typography,
} from "@mui/material";
import AddCircleOutlineIcon from "@mui/icons-material/AddCircleOutline";
import DeleteIcon from "@mui/icons-material/Delete";

import { WizardState } from "../types";
import { ColorField } from "../../../components/common/ColorPicker";
import WizardNumberField from "../components/WizardNumberField";

// The web app's default Accent color (server core/theme.py), which a new
// project has until it is customized.
const DEFAULT_BRAND = "#5B8ED6";
import { WizardAction } from "../wizardReducer";
import StepInstruction from "../components/StepInstruction";
import ShapeDrawInput from "../../../components/common/ShapeDrawInput";
import WizardSpeakerAudio from "../components/WizardSpeakerAudio";

interface SpeakersStepProps {
  state: WizardState;
  dispatch: (action: WizardAction) => void;
}

const SpeakersStep: React.FC<SpeakersStepProps> = ({ state, dispatch }) => {
  const { speakers, skipSpeakers } = state;

  const addSpeaker = () => {
    dispatch({
      type: "ADD_SPEAKER",
      speaker: {
        shape: null,
        audioFile: null,
        code: "",
        is_active: true,
        attenuation_distance: 0,
        min_volume: 0.0,
        max_volume: 1.0,
        fill_color: "", // "" = the project's Accent color
        border_color: "",
      },
    });
  };

  return (
    <Box>
      <StepInstruction title="Speakers">
        Speakers are audio sources that play continuously across an area of the
        map — ambience, a base loop, a soundbed. Each one needs a coverage area
        drawn on the map below; a speaker without one cannot be played.
      </StepInstruction>

      <FormControlLabel
        control={
          <Switch
            checked={skipSpeakers}
            onChange={(e) =>
              dispatch({ type: "SET_SKIP_SPEAKERS", skip: e.target.checked })
            }
          />
        }
        label="Skip speakers — I'll add them later"
        sx={{ mb: 2 }}
      />

      {!skipSpeakers && (
        <>
          {speakers.length === 0 && (
            <Typography
              color="text.secondary"
              sx={{ textAlign: "center", py: 3 }}
            >
              No speakers yet. Add one below.
            </Typography>
          )}

          {speakers.map((spk, index) => (
            <Card key={spk.tempId} variant="outlined" sx={{ mb: 2 }}>
              <CardContent>
                <Box
                  sx={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    mb: 1,
                  }}
                >
                  <Typography variant="subtitle1">
                    Speaker {index + 1}
                  </Typography>
                  <IconButton
                    color="error"
                    size="small"
                    onClick={() =>
                      dispatch({
                        type: "REMOVE_SPEAKER",
                        tempId: spk.tempId,
                      })
                    }
                    title="Remove speaker"
                  >
                    <DeleteIcon fontSize="small" />
                  </IconButton>
                </Box>

                <Grid container spacing={2}>
                  <Grid size={{ xs: 12, sm: 4 }}>
                    <TextField
                      label="Name"
                      value={spk.code}
                      onChange={(e) =>
                        dispatch({
                          type: "UPDATE_SPEAKER",
                          tempId: spk.tempId,
                          patch: { code: e.target.value },
                        })
                      }
                      fullWidth
                      size="small"
                      required
                      inputProps={{ maxLength: 10 }}
                      helperText="For you to tell speakers apart (up to 10 characters). Listeners don't see it."
                    />
                  </Grid>

                  {!spk.is_global && (
                  <Grid size={{ xs: 6, sm: 4 }}>
                    <WizardNumberField
                      label="Attenuation Distance"
                      integer
                      value={spk.attenuation_distance}
                      onChange={(n) =>
                        dispatch({
                          type: "UPDATE_SPEAKER",
                          tempId: spk.tempId,
                          patch: { attenuation_distance: n },
                        })
                      }
                      fullWidth
                      size="small"
                    />
                  </Grid>
                  )}

                  <Grid size={{ xs: 6, sm: 4 }}>
                    <FormControlLabel
                      control={
                        <Switch
                          checked={spk.is_active}
                          onChange={(e) =>
                            dispatch({
                              type: "UPDATE_SPEAKER",
                              tempId: spk.tempId,
                              patch: { is_active: e.target.checked },
                            })
                          }
                          size="small"
                        />
                      }
                      label="Active"
                    />
                  </Grid>

                  {/* Plays everywhere (server docs/027): no area or fade. */}
                  <Grid size={{ xs: 12, sm: 4 }}>
                    <FormControlLabel
                      control={
                        <Switch
                          checked={!!spk.is_global}
                          onChange={(e) =>
                            dispatch({
                              type: "UPDATE_SPEAKER",
                              tempId: spk.tempId,
                              patch: { is_global: e.target.checked },
                            })
                          }
                          size="small"
                        />
                      }
                      label="Plays everywhere"
                    />
                    <Typography variant="caption" color="text.secondary" display="block" sx={{ mt: -0.5 }}>
                      At its max volume, wherever the listener is — no area to draw.
                    </Typography>
                  </Grid>

                  <Grid size={{ xs: 6, sm: 2 }}>
                    <WizardNumberField
                      label="Min Volume"
                      value={spk.min_volume}
                      onChange={(n) =>
                        dispatch({
                          type: "UPDATE_SPEAKER",
                          tempId: spk.tempId,
                          patch: { min_volume: n },
                        })
                      }
                      fullWidth
                      size="small"
                      inputProps={{ min: 0, max: 1, step: 0.05 }}
                    />
                  </Grid>

                  <Grid size={{ xs: 6, sm: 2 }}>
                    <WizardNumberField
                      label="Max Volume"
                      value={spk.max_volume}
                      onChange={(n) =>
                        dispatch({
                          type: "UPDATE_SPEAKER",
                          tempId: spk.tempId,
                          patch: { max_volume: n },
                        })
                      }
                      fullWidth
                      size="small"
                      inputProps={{ min: 0, max: 1, step: 0.05 }}
                    />
                  </Grid>

                  <Grid size={{ xs: 6, sm: 4 }}>
                    <ColorField
                      label="Fill Color"
                      value={spk.fill_color}
                      onChange={(v) =>
                        dispatch({
                          type: "UPDATE_SPEAKER",
                          tempId: spk.tempId,
                          patch: { fill_color: v },
                        })
                      }
                      fullWidth
                      size="small"
                      defaultValue=""
                      // A new project starts on the default palette.
                      emptyColor={DEFAULT_BRAND}
                      helperText="Empty = the Accent color, or pick one"
                    />
                  </Grid>

                  <Grid size={{ xs: 6, sm: 4 }}>
                    <ColorField
                      label="Border Color"
                      value={spk.border_color}
                      onChange={(v) =>
                        dispatch({
                          type: "UPDATE_SPEAKER",
                          tempId: spk.tempId,
                          patch: { border_color: v },
                        })
                      }
                      fullWidth
                      size="small"
                      defaultValue=""
                      // Empty matches the fill.
                      emptyColor={spk.fill_color || DEFAULT_BRAND}
                      helperText="Empty = match the fill, or pick one"
                    />
                  </Grid>

                  <Grid size={{ xs: 12 }}>
                    <WizardSpeakerAudio
                      value={spk.audioFile}
                      onChange={(audioFile) =>
                        dispatch({
                          type: "UPDATE_SPEAKER",
                          tempId: spk.tempId,
                          patch: { audioFile },
                        })
                      }
                    />
                    {!spk.is_global && (
                    <ShapeDrawInput
                      value={spk.shape}
                      onChange={(shape) =>
                        dispatch({
                          type: "UPDATE_SPEAKER",
                          tempId: spk.tempId,
                          patch: { shape },
                        })
                      }
                      center={{
                        lat: state.project.latitude,
                        lng: state.project.longitude,
                      }}
                    />
                    )}
                  </Grid>
                </Grid>
              </CardContent>
            </Card>
          ))}

          <Box sx={{ textAlign: "center", mt: 2 }}>
            <Button
              variant="outlined"
              startIcon={<AddCircleOutlineIcon />}
              onClick={addSpeaker}
            >
              Add Speaker
            </Button>
          </Box>
        </>
      )}
    </Box>
  );
};

export default SpeakersStep;
