import { PublicAnalytics } from "@/components/public-analytics";
import { getPublicDashboard } from "@/lib/public-data";
export default function CalendarPage() { return <PublicAnalytics data={getPublicDashboard()} view="calendar" />; }
