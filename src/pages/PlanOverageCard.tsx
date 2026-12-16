// ---------------------------------------------------------------------------
// On the Plan page: the organization is over a smaller plan's limits. What
// happens when, and (owners) which projects stay. Server core/overage.py.
// ---------------------------------------------------------------------------
import {
  Alert,
  Card,
  CardContent,
  CardHeader,
  Checkbox,
  Chip,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  Typography,
} from "@mui/material";
import { useState } from "react";
import { useNotify } from "react-admin";
import { formatDay, keepProjects, Overage } from "../utilities/plans";

const PlanOverageCard = ({
  overage,
  canChoose,
  onChange,
}: {
  overage: Overage;
  canChoose: boolean;
  onChange: (o: Overage) => void;
}) => {
  const notify = useNotify();
  const [saving, setSaving] = useState(false);
  const before = overage.state === "grace" || overage.state === "offline_due";
  const kept = overage.keep_project_ids ?? [];

  const toggle = async (id: number) => {
    const next = kept.includes(id) ? kept.filter((k) => k !== id) : [...kept, id];
    setSaving(true);
    try {
      onChange(await keepProjects(next));
    } catch (e) {
      notify((e as Error)?.message || "Could not save your choice.", { type: "error" });
    } finally {
      setSaving(false);
    }
  };

  const offline = overage.projects.filter((p) => p.offline);

  return (
    <Card sx={{ borderColor: "warning.main", borderWidth: 2, borderStyle: "solid" }}>
      <CardHeader title={`Over the ${overage.plan} plan's limits`} />
      <CardContent>
        {before ? (
          <Alert severity="warning" sx={{ mb: 2 }}>
            Since {formatDay(overage.started_at)}, your organization has more than the{" "}
            {overage.plan} plan allows: {overage.over.join("; ")}.{" "}
            {overage.state === "grace" ? (
              <>
                Until <strong>{formatDay(overage.due_at)}</strong>, everything stays up, but you
                can&apos;t add more.
              </>
            ) : (
              <>The 60 days are up.</>
            )}{" "}
            Then the projects marked below go offline: they&apos;re no longer public, but nothing
            is deleted. To avoid that, delete some projects or media items, or choose a larger plan.
          </Alert>
        ) : (
          <Alert severity="error" sx={{ mb: 2 }}>
            These projects are offline because your organization stayed over the {overage.plan}{" "}
            plan&apos;s limits: {offline.map((p) => p.name).join(", ")}. They&apos;ll be deleted for
            good, with their recordings and files, on <strong>{formatDay(overage.due_at)}</strong>.
            To bring them back, get back within the plan&apos;s limits: delete other projects or
            media items, or choose a larger plan. You can still export them.
          </Alert>
        )}

        {before && (
          <Typography variant="body2" sx={{ mb: 1 }}>
            {canChoose
              ? "Tick the projects you want to keep, most important first. The rest are kept by " +
                "most recent change, as long as they fit the plan."
              : "Projects are kept by most recent change, as long as they fit the plan. An owner " +
                "can choose which stay."}
          </Typography>
        )}

        <Table size="small">
          <TableHead>
            <TableRow>
              {before && canChoose && <TableCell padding="checkbox">Keep</TableCell>}
              <TableCell>Project</TableCell>
              <TableCell align="right">Media items</TableCell>
              <TableCell />
            </TableRow>
          </TableHead>
          <TableBody>
            {overage.projects.map((p) => (
              <TableRow key={p.id}>
                {before && canChoose && (
                  <TableCell padding="checkbox">
                    <Checkbox
                      size="small"
                      checked={kept.includes(p.id)}
                      disabled={saving}
                      onChange={() => toggle(p.id)}
                      inputProps={{ "aria-label": `Keep ${p.name}` }}
                    />
                  </TableCell>
                )}
                <TableCell>{p.name}</TableCell>
                <TableCell align="right">{p.media.toLocaleString()}</TableCell>
                <TableCell align="right">
                  {p.offline ? (
                    <Chip size="small" color="error" label="Offline" />
                  ) : p.goes_offline ? (
                    <Chip size="small" color="warning" label="Goes offline" />
                  ) : before ? (
                    <Chip size="small" label="Stays" />
                  ) : null}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  );
};

export default PlanOverageCard;
