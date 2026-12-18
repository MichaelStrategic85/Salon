import { PublicAnalytics } from "@/components/public-analytics";
import { getPublicDashboard } from "@/lib/public-data";
export default function TreatmentsPage() { return <PublicAnalytics data={getPublicDashboard()} view="treatments" />; }
