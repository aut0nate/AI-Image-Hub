import { redirect } from "next/navigation";
import { getAdminSession } from "@/lib/auth";
export default async function NewImagePage() {
  if (!(await getAdminSession())) redirect("/login");
  redirect("/admin?edit=new");
}
