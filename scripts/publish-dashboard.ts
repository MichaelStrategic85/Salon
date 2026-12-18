import { publishDashboardData } from "../lib/local/publisher";

publishDashboardData()
  .then((data) => console.log(`Published dashboard data for ${data.summary.transactionCount} approved revenue transaction(s).`))
  .catch((error) => { console.error(error instanceof Error ? error.message : error); process.exitCode = 1; });
