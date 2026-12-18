import { notFound } from "next/navigation";

export function isLocalAdminEnabled() {
  return process.env.LOCAL_ADMIN_ENABLED === "true" && process.env.VERCEL !== "1";
}

export function assertLocalAdmin() {
  if (!isLocalAdminEnabled()) notFound();
}

export function localApiUnavailable() {
  return !isLocalAdminEnabled();
}
