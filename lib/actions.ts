"use server";

import fs from "node:fs/promises";
import path from "node:path";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { clearAdminSession, requireAdmin } from "./auth";
import type { StudioSettings } from "./generation-options";
import { saveStudioSettings, deleteImageRecord, getImage, updateImage } from "./db";
import { getUploadDir } from "./env";
import { formDetails, InputError } from "./ingest";

export async function logoutAction() {
  await clearAdminSession();
  redirect("/");
}

export async function saveImageAction(form: FormData) {
  await requireAdmin();
  const value = (key: string) => String(form.get(key) ?? "");
  const id = value("id");
  const existing = id ? getImage(id) : null;
  if (!existing) return "Image not found. Refresh Studio and try again.";
  try {
    const fields = formDetails(form, existing);
    if (!updateImage(id, fields, value("version")))
      return "This image has changed. Refresh Studio before editing again.";
  } catch (error) {
    return error instanceof InputError ? error.message : "Could not save the image. Try again.";
  }
  revalidatePath("/");
  revalidatePath("/admin");
  return null;
}

export async function deleteImageAction(id: string, version: string) {
  await requireAdmin();
  const image = getImage(id);
  if (!image || !deleteImageRecord(id, version)) return "Image changed. Refresh and try again.";
  if (image.imagePath.startsWith("/uploads/")) {
    await fs.rm(path.join(/* turbopackIgnore: true */ getUploadDir(), path.basename(image.imagePath)), {
      force: true,
    });
  }
  revalidatePath("/");
  revalidatePath("/admin");
  return null;
}

export async function saveSettingsAction(input: StudioSettings, previous: StudioSettings) {
  await requireAdmin();
  const error = saveStudioSettings(input, previous);
  if (!error) revalidatePath("/admin", "layout");
  return error;
}
