import type { Metadata } from "next";
import "./globals.css";
import { DashboardShell } from "@/components/dashboard-shell";
import { isLocalAdminEnabled } from "@/lib/local/access";

export const metadata: Metadata = {
  title: "KRG Ladies Salon | Intelligence Suite",
  description: "Approved financial and operational intelligence for KRG Ladies Salon.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body><DashboardShell localAdmin={isLocalAdminEnabled()}>{children}</DashboardShell></body></html>;
}
