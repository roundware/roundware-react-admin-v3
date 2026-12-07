// ---------------------------------------------------------------------------
// Duplicate a project, into this organization or another (server docs/043).
// Owners and admins only, here and in the organization copied into.
// ---------------------------------------------------------------------------
import React, { useMemo, useState } from "react";
import {
  Alert,
  Box,
  Button,
  Checkbox,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  FormGroup,
  MenuItem,
  TextField,
  Typography,
} from "@mui/material";
import { apiFetcher } from "../../roundwareDataProvider/tokenAuthProvider";
import type { StoredTenant } from "../../context/AuthProvider";

const CAN_DUPLICATE = ["owner", "admin", "superuser"];

/** Whether the signed-in person may duplicate projects in this organization. */
export const canDuplicate = (role?: string): boolean =>
  CAN_DUPLICATE.includes(role ?? "");

interface Props {
  project: { id: number; name: string };
  onClose: () => void;
}

interface Report {
  project: { id: number; name: string; tenant_slug: string };
  files: number;
  missing_files: string[];
}

const storedTenants = (): StoredTenant[] => {
  try {
    return JSON.parse(localStorage.getItem("tenants") || "[]");
  } catch {
    return [];
  }
};

const DuplicateProjectDialog: React.FC<Props> = ({ project, onClose }) => {
  const current = localStorage.getItem("tenant_slug") || "";
  const targets = useMemo(
    () => storedTenants().filter((t) => canDuplicate(t.role)),
    [],
  );
  const [name, setName] = useState(`${project.name} (copy)`);
  const [target, setTarget] = useState(current);
  const [contributions, setContributions] = useState(true);
  const [participants, setParticipants] = useState(false);
  const [history, setHistory] = useState(false);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [report, setReport] = useState<Report | null>(null);

  const elsewhere = target !== current;
  const choose =
    <T,>(set: (v: T) => void) =>
    (v: T) => {
      setError(null);
      set(v);
    };
  const targetName = targets.find((t) => t.slug === target)?.name ?? target;

  const duplicate = async () => {
    setWorking(true);
    setError(null);
    try {
      const { json } = await apiFetcher(`/projects/${project.id}/duplicate/`, {
        method: "POST",
        body: JSON.stringify({
          name: name.trim(),
          target_tenant_slug: target,
          contributions,
          participants,
          history: participants && history,
        }),
      });
      setReport(json as Report);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setWorking(false);
    }
  };

  const openCopy = () => {
    if (!report) return;
    // A full load, so the organization and its project list are fresh.
    window.location.assign(
      `/project/${report.project.id}?tenant=${encodeURIComponent(report.project.tenant_slug)}`,
    );
  };

  return (
    <Dialog
      open
      onClose={working ? undefined : onClose}
      maxWidth="sm"
      fullWidth
    >
      <DialogTitle>Duplicate “{project.name}”</DialogTitle>
      <DialogContent>
        {report ? (
          <Box sx={{ pt: 1 }}>
            <Typography variant="body1" gutterBottom>
              “{report.project.name}” is ready in {targetName}, with{" "}
              {report.files} file
              {report.files === 1 ? "" : "s"} copied.
            </Typography>
            {report.missing_files.length > 0 && (
              <Alert severity="warning" sx={{ mt: 1 }}>
                {report.missing_files.length} file
                {report.missing_files.length === 1 ? " was" : "s were"} missing
                from the original and couldn't be copied. The rows that use them
                were copied anyway.
              </Alert>
            )}
          </Box>
        ) : (
          <Box sx={{ display: "flex", flexDirection: "column", gap: 2, pt: 1 }}>
            <TextField
              label="Name of the copy"
              value={name}
              onChange={(e) => choose(setName)(e.target.value)}
              disabled={working}
              fullWidth
            />
            {targets.length > 1 && (
              <TextField
                select
                label="Copy into"
                value={target}
                onChange={(e) => choose(setTarget)(e.target.value)}
                disabled={working}
                helperText="Organizations where you're an owner or admin."
                fullWidth
              >
                {targets.map((t) => (
                  <MenuItem key={t.slug} value={t.slug}>
                    {t.name}
                    {t.slug === current ? " (this organization)" : ""}
                  </MenuItem>
                ))}
              </TextField>
            )}
            <Box>
              <Typography variant="body2" color="text.secondary" gutterBottom>
                The copy gets the project's settings, languages, branding, tags,
                menus, speakers and audio tracks, with their files. It starts
                unpublished.
              </Typography>
              <FormGroup>
                <FormControlLabel
                  control={
                    <Checkbox
                      checked={contributions}
                      onChange={(e) =>
                        choose(setContributions)(e.target.checked)
                      }
                      disabled={working}
                    />
                  }
                  label="Contributions, with their files (and participants' loops)"
                />
                <FormControlLabel
                  control={
                    <Checkbox
                      checked={participants}
                      onChange={(e) =>
                        choose(setParticipants)(e.target.checked)
                      }
                      disabled={working}
                    />
                  }
                  label="Participants and their visits"
                />
                <FormControlLabel
                  sx={{ pl: 3 }}
                  control={
                    <Checkbox
                      checked={participants && history}
                      onChange={(e) => choose(setHistory)(e.target.checked)}
                      disabled={working || !participants}
                    />
                  }
                  label="Listen history, likes and events"
                />
              </FormGroup>
            </Box>
            {contributions && elsewhere && (
              <Alert severity="warning">
                Participants agreed to share their contributions with this
                project. Copy them into another organization only if you have
                the right to use them there. If a participant later withdraws,
                delete their contributions from the copy too.
              </Alert>
            )}
            {working && (
              <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
                <CircularProgress size={18} />
                <Typography variant="body2" color="text.secondary">
                  Copying. A large project can take a few minutes.
                </Typography>
              </Box>
            )}
            {error && <Alert severity="error">{error}</Alert>}
          </Box>
        )}
      </DialogContent>
      <DialogActions>
        {report ? (
          <>
            <Button onClick={onClose}>Close</Button>
            <Button variant="contained" onClick={openCopy}>
              Open the copy
            </Button>
          </>
        ) : (
          <>
            <Button onClick={onClose} disabled={working}>
              Cancel
            </Button>
            <Button
              variant="contained"
              onClick={duplicate}
              disabled={working || !name.trim()}
            >
              Duplicate
            </Button>
          </>
        )}
      </DialogActions>
    </Dialog>
  );
};

export default DuplicateProjectDialog;
