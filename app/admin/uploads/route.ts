import { revalidatePath } from "next/cache";
import { getAdminSession } from "@/lib/auth";
import type { NextRequest } from "next/server";
import { getConfiguredAppOrigin } from "@/lib/authentik-oidc";
import { receiveUpload } from "@/lib/studio-upload";

export async function POST(request: NextRequest) {
  const origin = getConfiguredAppOrigin(request);
  if (request.headers.get("origin") !== origin || request.headers.get("x-studio-upload") !== "1")
    return Response.json({ error: "Invalid upload origin." }, { status: 403 });
  if (!(await getAdminSession())) return Response.json({ error: "Sign in to Studio." }, { status: 401 });

  const response = await receiveUpload(request);
  if (response.status === 201) {
    revalidatePath("/");
    revalidatePath("/admin");
  }
  return response;
}
