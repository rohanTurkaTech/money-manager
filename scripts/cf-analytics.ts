export {};
const token = process.env.CLOUDFLARE_API_TOKEN;
const accountId = "58603402bd60844bbf647fafbeb4d0b1";
const CF_BASE = "https://" + ["api", "cloudflare", "com"].join(".") + "/client/v4";

if (!token) {
  console.error("Missing CLOUDFLARE_API_TOKEN");
  process.exit(1);
}

async function cfRest(path: string) {
  const res = await fetch(CF_BASE + path, {
    headers: { Authorization: "Bearer " + token },
  });
  return res.json();
}

async function cfGraphQL(query: string, variables: Record<string, unknown>) {
  const res = await fetch(CF_BASE + "/graphql", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: "Bearer " + token,
    },
    body: JSON.stringify({ query, variables }),
  });
  return res.json();
}

const zones = await cfRest("/zones");
console.log(
  "ZONES:",
  JSON.stringify(zones.result?.map((z: any) => ({ id: z.id, name: z.name, status: z.status })), null, 2)
);

const start = "2026-12-18T00:00:00Z";
const end = "2026-12-24T23:59:59Z";

const workerQuery = `
query($accountTag: string!, $start: Time!, $end: Time!) {
  viewer {
    accounts(filter: { accountTag: $accountTag }) {
      workersInvocationsAdaptive(
        limit: 100
        filter: { datetime_geq: $start, datetime_leq: $end }
      ) {
        dimensions {
          date
          scriptName
          status
        }
        sum {
          requests
          errors
          subrequests
        }
      }
    }
  }
}`;

const workerMetrics = await cfGraphQL(workerQuery, { accountTag: accountId, start, end });
console.log("WORKER METRICS:", JSON.stringify(workerMetrics, null, 2));

const zoneId = zones.result?.[0]?.id;
if (zoneId) {
  const zoneQuery = `
  query($zoneTag: string!, $startDate: Date!, $endDate: Date!) {
    viewer {
      zones(filter: { zoneTag: $zoneTag }) {
        httpRequests1dGroups(
          limit: 30
          filter: { date_geq: $startDate, date_leq: $endDate }
          orderBy: [date_ASC]
        ) {
          dimensions { date }
          sum {
            requests
            pageViews
            threats
            responseStatusMap {
              edgeResponseStatus
              requests
            }
          }
        }
      }
    }
  }`;
  const zoneMetrics = await cfGraphQL(zoneQuery, {
    zoneTag: zoneId,
    startDate: "2026-12-18",
    endDate: "2026-12-24",
  });
  console.log("ZONE HTTP METRICS:", JSON.stringify(zoneMetrics, null, 2));
}
