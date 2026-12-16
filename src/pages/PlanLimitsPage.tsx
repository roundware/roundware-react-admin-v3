// ---------------------------------------------------------------------------
// Platform → Plan limits (superusers): organizations over a smaller plan.
// Taking projects offline, and deleting them 90 days later, each wait here
// for a superuser to approve, postpone or cancel. Server core/overage.py.
// ---------------------------------------------------------------------------
import {
  Alert,
  Box,
  Button,
  Card,
  CardActions,
  CardContent,
  CardHeader,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  Typography,
} from "@mui/material";
import { useCallback, useEffect, useState } from "react";
import { Title, useNotify } from "react-admin";
import { apiFetcher } from "../roundwareDataProvider/tokenAuthProvider";
import { formatDay, Overage } from "../utilities/plans";

const STEP: Record<string, { label: string; color: "default" | "warning" | "error" | "success" }> = {
  grace: { label: "60 days to get back under", color: "default" },
  offline_due: { label: "Waiting for you: take offline", color: "warning" },
  offline: { label: "Projects offline", color: "default" },
  delete_due: { label: "Waiting for you: delete for good", color: "error" },
  ended: { label: "Ended", color: "success" },
};

const ENDED: Record<string, string> = {
  fits: "Back within the plan",
  no_plan: "No plan any more",
  cancelled: "Cancelled",
  deleted: "Offline projects deleted",
};

type Action = "approve" | "postpone" | "cancel";

const PlanLimitsPage = () => {
  const notify = useNotify();
  const [rows, setRows] = useState<Overage[] | null>(null);
  const [asking, setAsking] = useState<{ ov: Overage; action: Action } | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const { json } = await apiFetcher("/plan-overages/");
      setRows(json as Overage[]);
    } catch (e) {
      notify((e as Error)?.message || "Could not load plan limits.", { type: "error" });
      setRows([]);
    }
  }, [notify]);

  useEffect(() => {
    load();
  }, [load]);

  const act = async () => {
    if (!asking) return;
    setBusy(true);
    try {
      await apiFetcher(`/plan-overages/${asking.ov.id}/${asking.action}/`, { method: "POST" });
      notify("Done.", { type: "success" });
      await load();
    } catch (e) {
      notify((e as Error)?.message || "That didn't work.", { type: "error" });
    } finally {
      setBusy(false);
      setAsking(null);
    }
  };

  if (!rows) {
    return (
      <Box sx={{ display: "flex", justifyContent: "center", mt: 8 }}>
        <Title title="Plan limits" />
        <CircularProgress />
      </Box>
    );
  }

  const affected = (ov: Overage) =>
    ov.state === "delete_due"
      ? ov.projects.filter((p) => p.offline)
      : ov.projects.filter((p) => p.goes_offline);

  const question = (ov: Overage, action: Action) => {
    const names = affected(ov).map((p) => p.name).join(", ");
    if (action === "approve" && ov.state === "offline_due")
      return {
        title: `Take ${affected(ov).length} project(s) offline?`,
        text: `${names} in ${ov.tenant_name} will go offline: no longer public, nothing deleted. Their owners are emailed, and deletion falls due in 90 days, again only once approved.`,
        button: "Take offline",
      };
    if (action === "approve")
      return {
        title: `Delete ${affected(ov).length} project(s) for good?`,
        text: `${names} in ${ov.tenant_name} will be deleted, with every recording and media file. This can't be undone.`,
        button: "Delete for good",
      };
    if (action === "postpone")
      return {
        title: "Postpone 30 days?",
        text: `Nothing happens now. ${ov.tenant_name}'s owners have 30 more days, and you'll be asked again then.`,
        button: "Postpone",
      };
    return {
      title: "Cancel these steps?",
      text: `Nothing more will happen for ${ov.tenant_name}, and any offline projects come back online. If they're still over, nothing starts again unless an owner changes plan.`,
      button: "Cancel the steps",
    };
  };

  const open = rows.filter((r) => r.state !== "ended");
  const ended = rows.filter((r) => r.state === "ended");
  const q = asking && question(asking.ov, asking.action);

  return (
    <Box sx={{ maxWidth: 1000, mx: "auto", mt: 3, mb: 6, px: 2 }}>
      <Title title="Plan limits" />
      <Stack spacing={3}>
        <Typography variant="body2" color="text.secondary">
          Organizations that moved to a plan they&apos;re over. They have 60 days to get back
          under; then the projects that put them over go offline, and 90 days later they&apos;re
          deleted. Neither happens until you approve it here; you&apos;re emailed when one is
          waiting. Getting back within the plan ends it by itself.
        </Typography>

        {open.length === 0 && <Alert severity="success">No organization is over its plan.</Alert>}

        {open.map((ov) => {
          const due = ov.state === "offline_due" || ov.state === "delete_due";
          return (
            <Card key={ov.id} variant="outlined" sx={due ? { borderColor: "warning.main", borderWidth: 2 } : undefined}>
              <CardHeader
                title={`${ov.tenant_name} · ${ov.plan} plan`}
                subheader={`Over since ${formatDay(ov.started_at)}: ${ov.over.join("; ")}`}
                action={<Chip label={STEP[ov.state].label} color={STEP[ov.state].color} />}
              />
              <CardContent sx={{ pt: 0 }}>
                <Typography variant="body2" sx={{ mb: 1 }}>
                  {ov.state === "grace" && <>The 60 days end on {formatDay(ov.due_at)}.</>}
                  {ov.state === "offline" && (
                    <>
                      Offline since {formatDay(ov.offline_at)} (approved by{" "}
                      {ov.offline_approved_by}); deletion falls due on {formatDay(ov.due_at)}.
                    </>
                  )}
                  {ov.state === "offline_due" && <>The 60 days are up. Approving takes these offline:</>}
                  {ov.state === "delete_due" && <>The 90 days are up. Approving deletes these for good:</>}
                </Typography>
                <Table size="small">
                  <TableHead>
                    <TableRow>
                      <TableCell>Project</TableCell>
                      <TableCell align="right">Media items</TableCell>
                      <TableCell />
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {ov.projects.map((p) => (
                      <TableRow key={p.id}>
                        <TableCell>{p.name}</TableCell>
                        <TableCell align="right">{p.media.toLocaleString()}</TableCell>
                        <TableCell align="right">
                          {p.offline ? (
                            <Chip size="small" color="error" label="Offline" />
                          ) : p.goes_offline ? (
                            <Chip size="small" color="warning" label="Goes offline" />
                          ) : (
                            <Chip size="small" label="Stays" />
                          )}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </CardContent>
              <CardActions sx={{ justifyContent: "flex-end", px: 2, pb: 2 }}>
                <Button color="inherit" onClick={() => setAsking({ ov, action: "cancel" })}>
                  Cancel the steps
                </Button>
                {due && (
                  <>
                    <Button variant="outlined" onClick={() => setAsking({ ov, action: "postpone" })}>
                      Postpone 30 days
                    </Button>
                    <Button
                      variant="contained"
                      color={ov.state === "delete_due" ? "error" : "primary"}
                      onClick={() => setAsking({ ov, action: "approve" })}
                    >
                      {ov.state === "delete_due" ? "Approve deletion" : "Approve taking offline"}
                    </Button>
                  </>
                )}
              </CardActions>
            </Card>
          );
        })}

        {ended.length > 0 && (
          <Card variant="outlined">
            <CardHeader title="Ended in the last 30 days" />
            <CardContent sx={{ pt: 0 }}>
              <Table size="small">
                <TableBody>
                  {ended.map((ov) => (
                    <TableRow key={ov.id}>
                      <TableCell>{ov.tenant_name}</TableCell>
                      <TableCell>{ov.plan}</TableCell>
                      <TableCell>{ENDED[ov.end_reason] ?? ov.end_reason}</TableCell>
                      <TableCell align="right">{formatDay(ov.ended_at)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        )}
      </Stack>

      <Dialog open={!!asking} onClose={() => setAsking(null)} maxWidth="xs" fullWidth>
        <DialogTitle>{q?.title}</DialogTitle>
        <DialogContent>
          <Typography variant="body2">{q?.text}</Typography>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setAsking(null)}>Back</Button>
          <Button
            variant="contained"
            color={asking?.action === "approve" && asking.ov.state === "delete_due" ? "error" : "primary"}
            disabled={busy}
            onClick={act}
          >
            {q?.button}
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
};

export default PlanLimitsPage;
