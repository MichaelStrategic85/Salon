import { LocalReview } from "@/components/local-review";
import { assertLocalAdmin } from "@/lib/local/access";
export default function ReviewPage() { assertLocalAdmin(); return <div className="space-y-6"><header><p className="eyebrow">Private local workflow</p><h1 className="font-display mt-1 text-4xl font-bold tracking-tight">Document review</h1><p className="mt-2 text-sm muted">Compare every extraction against its original document before it contributes to reporting.</p></header><LocalReview /></div>; }
