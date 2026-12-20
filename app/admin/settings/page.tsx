import { redirect } from "next/navigation";
import { getAdminSession } from "@/lib/auth";
import { studioSettings } from "@/lib/db";
import { StudioSettingsPage } from "@/components/StudioSettingsPage";

export default async function SettingsPage() {
  if (!(await getAdminSession())) redirect("/login");
  const initial = studioSettings();
  return <StudioSettingsPage initial={initial} />;
}
