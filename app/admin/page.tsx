import { uploadChoices } from "@/lib/generation-options";
import { redirect, notFound } from "next/navigation";
import { AdminShell } from "@/components/AdminShell";
import { getAdminSession } from "@/lib/auth";
import { studioImages, studioSettings } from "@/lib/db";

export default async function AdminPage({ searchParams }: { searchParams: Promise<{ edit?: string }> }) {
  const owner = await getAdminSession();
  if (!owner) redirect("/login");
  const { edit } = await searchParams;
  const images = studioImages();
  if (edit && edit !== "new" && !images.some((i) => i.id === edit)) notFound();
  return (
    <AdminShell
      images={images}
      history={uploadChoices(studioSettings())}
      initial={edit}
      local={process.env.STUDIO_LOCAL === "1"}
      autoTagDefault={Boolean(process.env.OPENAI_API_KEY?.trim())}
    />
  );
}
