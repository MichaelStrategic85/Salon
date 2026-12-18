"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { BarChart3, CalendarDays, FileSearch, FolderSync, LayoutDashboard, ReceiptText, Settings2, Sparkles, UsersRound, WandSparkles } from "lucide-react";
import { cn } from "@/lib/utils";

const publicItems = [
  ["Overview", "/", LayoutDashboard],
  ["Revenue analytics", "/revenue", BarChart3],
  ["Expense analytics", "/expenses", ReceiptText],
  ["Treatment analytics", "/treatments", Sparkles],
  ["Calendar", "/calendar", CalendarDays],
] as const;
const localItems = [
  ["Employee performance", "/employees", UsersRound],
  ["Document review", "/review", FileSearch],
  ["Data import", "/import", FolderSync],
  ["Settings", "/settings", Settings2],
] as const;

export function DashboardShell({ children, localAdmin }: { children: React.ReactNode; localAdmin: boolean }) {
  const pathname = usePathname();
  const items = localAdmin ? [...publicItems, ...localItems] : publicItems;
  return <div className="shell">
    <aside className="sidebar">
      <Link href="/" className="flex items-center gap-3 px-2">
        <span className="brand-mark">K</span>
        <span><strong className="block text-sm tracking-wide">KRG Ladies Salon</strong><small className="text-xs text-[#9eb6b0]">Intelligence suite</small></span>
      </Link>
      <nav className="mt-8">
        {items.map(([label, href, Icon]) => <Link key={href} href={href} className={cn("nav-link", pathname === href && "active")}><Icon size={17} /><span>{label}</span></Link>)}
      </nav>
      <div className="sidebar-foot mt-auto rounded-xl border border-white/10 bg-white/5 p-3 text-xs text-[#a7beb8]">
        <WandSparkles size={15} className="mb-2 text-[#cceee0]" />
        Public views contain aggregated approved data only.
      </div>
    </aside>
    <main className="main">{children}</main>
  </div>;
}
