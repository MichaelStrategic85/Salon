import { execFileSync } from "node:child_process";
import { appendFileSync, existsSync } from "node:fs";
import path from "node:path";
import { processConfiguredFolder } from "../lib/local/processor";
import { publishDashboardData } from "../lib/local/publisher";

const dashboardFile = "data/public-dashboard.json";

function say(message: string) {
  console.log(message);
  appendFileSync(path.join(process.cwd(), "local-data", "daily-update.log"), `${new Date().toISOString()} ${message}\n`);
}

const git = (...args: string[]) => execFileSync("git", args, { encoding: "utf8", windowsHide: true, env: { ...process.env, GIT_TERMINAL_PROMPT: "0" } }).trim();

/** Pushes the aggregate figures only, and never carries along other unpublished work. */
function publishToSite() {
  if (process.env.SITE_AUTO_PUBLISH !== "true") return "The live site was not updated because SITE_AUTO_PUBLISH is off.";
  if (git("branch", "--show-current") !== "main") return "The live site was not updated because the project is not on the main branch.";
  git("fetch", "origin", "main");
  const [behind, ahead] = git("rev-list", "--left-right", "--count", "origin/main...HEAD").split(/\s+/).map(Number);
  const changed = git("status", "--porcelain", "--", dashboardFile) !== "";
  // A push that failed yesterday leaves our own commit behind; that one is safe to send again.
  const onlyFigures = git("diff", "--name-only", "origin/main...HEAD").split("\n").filter(Boolean).every((file) => file === dashboardFile);
  if (behind || !onlyFigures) return "The live site was not updated because this computer and GitHub have other changes to sync first.";
  if (!changed && !ahead) return "No figures changed, so the live site is already up to date.";
  if (changed) git("commit", "-m", "Update salon dashboard figures", "--", dashboardFile);
  git("push", "origin", "main");
  return "The new figures were pushed to the live site.";
}

async function main() {
  if (existsSync(".env.local")) process.loadEnvFile(".env.local");
  say("Daily update started.");
  const result = await processConfiguredFolder(say);
  const data = await publishDashboardData();
  say(`${result.scanned} files found, ${result.processed} new read, ${result.failed} failed. ${result.approved} records approved, ${result.pendingReview} need review.`);
  say(`Dashboard covers ${data.period.from ?? "no dates"} to ${data.period.to ?? "no dates"}.`);
  say(publishToSite());
  if (result.stopped) say(`STOPPED EARLY: ${result.stopped}`);
  if (result.failed) process.exitCode = 1;
}

main().catch((error) => { say(`FAILED: ${error instanceof Error ? error.message : error}`); process.exitCode = 1; });
