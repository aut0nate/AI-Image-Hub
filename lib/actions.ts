"use server";

import { analyseUpload } from "./upload-suggestions";
import fs from "node:fs/promises";
import path from "node:path";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { clearAdminSession, requireAdmin } from "./auth";
import type { StudioSettings } from "./generation-options";
import { saveStudioSettings, deleteImageRecord, getImage, updateImage } from "./db";
import { getUploadDir } from "./env";
import { details, ingest, InputError, maxBytes } from "./ingest";

export async function logoutAction() {
  await clearAdminSession();
  redirect("/");
}

export async function saveImageAction(form: FormData) {
  await requireAdmin();
  const value = (key: string) => String(form.get(key) ?? "");
  const id = value("id");
  const existing = id ? getImage(id) : null;
  const date = value("date");
  try {
    const fields = details(
      {
        title: value("title"),
        prompt: value("prompt"),
        provider: value("provider"),
        model: value("model"),
        categories: form.getAll("categories").map(String),
        tags: form.getAll("tags").map(String),
        createdAt: existing?.createdAt.slice(0, 10) === date ? existing.createdAt : date + "T12:00:00.000Z",
      },
      existing?.status === "Published" || value("intent") === "publish",
    );
    if (id) {
      if (!updateImage(id, fields, value("version")))
        return "This image has changed. Refresh Studio before editing again.";
    } else {
      const file = form.get("image");
      if (!(file instanceof File) || !file.size || file.size > maxBytes)
        return "Choose an image up to 15 MB.";
      const result = await ingest(Buffer.from(await file.arrayBuffer()), fields);
      if (result.duplicate) return "This file is already in Studio. Find the existing entry in your library.";
    }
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

export async function suggestUploadAction(file: File, useAI: boolean) {
  await requireAdmin();
  if (!(file instanceof File) || !file.size || file.size > maxBytes) throw Error("Invalid file");
  return analyseUpload(Buffer.from(await file.arrayBuffer()), file.name, useAI === true);
}

export async function saveSettingsAction(input: StudioSettings, previous: StudioSettings) {
  await requireAdmin();
  const error = saveStudioSettings(input, previous);
  if (!error) revalidatePath("/admin", "layout");
  return error;
}
