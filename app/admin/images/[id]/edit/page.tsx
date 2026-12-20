import { redirect } from "next/navigation";
import { getAdminSession } from "@/lib/auth";
export default async function EditPage({ params }: { params: Promise<{ id: string }> }) {
  if (!(await getAdminSession())) redirect("/login");
  redirect("/admin?edit=" + encodeURIComponent((await params).id));
}
