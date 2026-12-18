import { LocalConsole } from "@/components/local-console";
import { assertLocalAdmin } from "@/lib/local/access";
export default function ImportPage() { assertLocalAdmin(); return <div className="space-y-6"><header><p className="eyebrow">Private local workflow</p><h1 className="font-display mt-1 text-4xl font-bold tracking-tight">Data import</h1><p className="mt-2 max-w-2xl text-sm muted">Source documents never move to the public dashboard. New files are fingerprinted, parsed conservatively, and placed in review.</p></header><LocalConsole /></div>; }
