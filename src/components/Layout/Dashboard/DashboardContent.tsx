import { Hearing, RecordVoiceOver, WatchLater } from "@mui/icons-material";
import { Box, CircularProgress, Grid } from "@mui/material";
import { useQuery } from "@tanstack/react-query";
import AssetMediaTypesChart from "components/charts/AssetMediaTypesChart";
import AssetsChart from "components/charts/AssetsChart";
import BrowsersChart from "components/charts/BrowsersChart";
import { ChartsDataProvider } from "components/charts/ChartsData";
import ClientTypeChart from "components/charts/ClientTypeChart";
import ListenEventsChart from "components/charts/ListenEventsChart";
import SessionsChart from "components/charts/SessionsChart";
import { useProjects } from "context/ProjectsContext";
import React from "react";
import { apiFetcher } from "roundwareDataProvider/tokenAuthProvider";
import { ResourceList } from "../../../App";
import CardWithIcon from "./CardWithIcon";

const DashboardContent = () => {
  const project = useProjects();
  const projectId = project?.selectedProject?.id;

  const assetsCountQuery = useQuery({
    queryKey: ["assetsCount", projectId],
    queryFn: () =>
      apiFetcher(
        `/assets/count/?project_id=${projectId}&submitted=true`
      ),
    enabled: !!projectId,
  });

  // Every recording, submitted or not: a project that reviews each one, or
  // only collects them (a podcast's listener feedback), has few submitted.
  const allAssetsCountQuery = useQuery({
    queryKey: ["allAssetsCount", projectId],
    queryFn: () => apiFetcher(`/assets/count/?project_id=${projectId}`),
    enabled: !!projectId,
  });
  const countOf = (q: { data?: { json?: unknown } }) =>
    ((q.data?.json as { count?: number } | undefined)?.count ?? 0).toLocaleString();

  const listenEventsCountQuery = useQuery({
    queryKey: ["listeneventsCount", projectId],
    queryFn: () =>
      // Contributions heard; speakers are in the history too (docs/010).
      apiFetcher(`/listeninghistoryitems/count/?project_id=${projectId}&kind=asset`),
    enabled: !!projectId,
  });

  const sessionsCountQuery = useQuery({
    queryKey: ["sessionsCount", projectId],
    queryFn: () =>
      apiFetcher(`/sessions/count/?project_id=${projectId}`),
    enabled: !!projectId,
  });

  return (
    <ChartsDataProvider>
      <div>
        <Grid container spacing={4} mb={10}>
          <Grid container spacing={3} size={{ md: 12, xs: 12 }}>
            <Grid size={{ md: 2, xs: 6 }}>
              <CardWithIcon
                icon={Hearing}
                title="Listens"
                subtitle={
                  listenEventsCountQuery.isLoading ? (
                    <CircularProgress
                      size={20}
                      sx={{
                        margin: "0 auto",
                      }}
                    />
                  ) : (
                    (
                      listenEventsCountQuery.data?.json as unknown as {
                        count: number;
                      }
                    )?.count?.toLocaleString() || `0`
                  )
                }
                to={ResourceList.includes(`listeninghistoryitems`) && "listeninghistoryitems"}
                helperText={`Total`}
              />
            </Grid>

            <Grid size={{ md: 2, xs: 6 }}>
              <CardWithIcon
                icon={RecordVoiceOver}
                title="Recordings"
                subtitle={
                  assetsCountQuery.isLoading || allAssetsCountQuery.isLoading ? (
                    <CircularProgress
                      size={20}
                      sx={{
                        margin: "0 auto",
                      }}
                    />
                  ) : (
                    // Submitted, then the total, smaller: the card stays
                    // the size of the others.
                    <>
                      {countOf(assetsCountQuery)}
                      <Box
                        component="span"
                        sx={{ fontSize: "0.6em", color: "text.secondary", whiteSpace: "nowrap" }}
                      >
                        {" / "}
                        {countOf(allAssetsCountQuery)}
                      </Box>
                    </>
                  )
                }
                to={ResourceList.includes(`assets`) && "assets"}
                helperText={`Submitted / total`}
              />
            </Grid>

            <Grid size={{ md: 2, xs: 12 }}>
              <CardWithIcon
                icon={WatchLater}
                title="Sessions"
                subtitle={
                  sessionsCountQuery.isLoading ? (
                    <CircularProgress
                      size={20}
                      sx={{
                        margin: "0 auto",
                      }}
                    />
                  ) : (
                    (
                      sessionsCountQuery.data?.json as unknown as {
                        count: number;
                      }
                    )?.count?.toLocaleString() || `0`
                  )
                }
                to={ResourceList.includes(`sessions`) && "sessions"}
                helperText={`Total`}
              />
            </Grid>
          </Grid>

          <Grid container size={{ xs: 12, md: 12 }} spacing={3}>
            <Grid size={{ xs: 12, md: 4, lg: 4 }}>
              <AssetMediaTypesChart />
            </Grid>

            <Grid container size={{ xs: 4, md: 4 }}>
              <ClientTypeChart />
            </Grid>

            <Grid container size={{ xs: 4, md: 4 }}>
              <BrowsersChart />
            </Grid>

            <Grid size={{ xs: 12, md: 12, lg: 12 }}>
              <AssetsChart />
            </Grid>

            <Grid size={{ xs: 12, md: 12, lg: 12 }}>
              <SessionsChart />
            </Grid>

            <Grid size={{ xs: 12, md: 12, lg: 12 }}>
              <ListenEventsChart />
            </Grid>

            {/* moved inside the listening history chart */}
            {/* <Grid item xs={12}>
            {assets && listenEvents ? (
              <AssetListensChart
                assets={assets as GetListResult<IAsset>}
                listenEvents={listenEvents as GetListResult<IListenEvent>}
              />
            ) : (
              <CircularProgress />
            )}
          </Grid> */}
          </Grid>
        </Grid>
      </div>
    </ChartsDataProvider>
  );
};

export default React.memo(DashboardContent);
