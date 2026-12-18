import { PublicAnalytics } from "@/components/public-analytics";
import { getPublicDashboard } from "@/lib/public-data";
export default function RevenuePage() { return <PublicAnalytics data={getPublicDashboard()} view="revenue" />; }
