import { PublicAnalytics } from "@/components/public-analytics";
import { getPublicDashboard } from "@/lib/public-data";

export default function Page() { return <PublicAnalytics data={getPublicDashboard()} view="overview" />; }
