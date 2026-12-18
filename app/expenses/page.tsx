import { PublicAnalytics } from "@/components/public-analytics";
import { getPublicDashboard } from "@/lib/public-data";
export default function ExpensesPage() { return <PublicAnalytics data={getPublicDashboard()} view="expenses" />; }
