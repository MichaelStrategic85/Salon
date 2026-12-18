import { LocalSettings } from "@/components/local-settings";
import { assertLocalAdmin } from "@/lib/local/access";
export default function SettingsPage() { assertLocalAdmin(); return <div className="space-y-6"><header><p className="eyebrow">Private local workflow</p><h1 className="font-display mt-1 text-4xl font-bold tracking-tight">Settings</h1><p className="mt-2 text-sm muted">Configure the local connection and transparent filename rules without hardcoding a Windows path.</p></header><LocalSettings /></div>; }
