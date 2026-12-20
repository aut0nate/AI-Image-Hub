import { createHash, randomUUID } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import { insertImage } from "./db";
import { getUploadDir } from "./env";
import { labels, metadata } from "./matching";
import type { Details } from "./types";

export const maxBytes = 15 * 1024 * 1024;
export class InputError extends Error {}
export function formDetails(form: FormData, existing?: Pick<Details, "createdAt" | "status">) {
  const value = (key: string) => String(form.get(key) ?? "");
  const date = value("date");
  return details(
    {
      title: value("title"),
      prompt: value("prompt").replace(/\r\n/g, "\n"),
      provider: value("provider"),
      model: value("model"),
      categories: form.getAll("categories").map(String),
      tags: form.getAll("tags").map(String),
      createdAt: existing?.createdAt.slice(0, 10) === date ? existing.createdAt : date + "T12:00:00.000Z",
    },
    existing?.status === "Published" || value("intent") === "publish",
  );
}

export function details(input: Omit<Details, "status">, publish: boolean): Details {
  const { provider, model } = metadata(input.provider, input.model);
  const categories = labels(input.categories),
    tags = labels(input.tags);
  const { prompt, createdAt } = input;
  if (!prompt.trim()) throw new InputError("Enter the original prompt.");
  if (
    prompt.length > 50000 ||
    [input.title, provider, model].some((v) => v.length > 200) ||
    [...categories, ...tags].some((v) => v.length > 80) ||
    categories.length > 30 ||
    tags.length > 60
  )
    throw new InputError(
      "Use up to 50,000 prompt characters, 200 per field, 30 categories and 60 tags of up to 80 characters.",
    );
  if (
    !/^\d{4}-\d\d-\d\dT/.test(createdAt) ||
    !Number.isFinite(Date.parse(createdAt)) ||
    new Date(createdAt).toISOString().slice(0, 10) !== createdAt.slice(0, 10)
  )
    throw new InputError("Choose a valid image date.");
  const complete = !!(provider && model && categories.length);
  if (publish && !complete)
    throw new InputError("Add a provider, model and at least one category before publishing.");
  return {
    title: input.title.trim() || prompt.trim().replace(/\s+/g, " ").slice(0, 54),
    prompt,
    provider,
    model,
    categories,
    tags,
    createdAt,
    status: publish ? "Published" : complete ? "Draft" : "Needs review",
  };
}

async function prepare(buffer: Buffer) {
  try {
    const image = sharp(buffer, { animated: true, limitInputPixels: 64000000 });
    const info = await image.metadata();
    if (!["avif", "heif", "jpeg", "png", "gif", "webp"].includes(info.format)) throw new Error();
    if (info.format === "gif") {
      const gif = await image.gif().toBuffer();
      return { bytes: gif, ext: ".gif", width: info.width, height: info.pageHeight ?? info.height };
    }
    const output = await sharp(buffer, { limitInputPixels: 64000000 })
      .rotate()
      .resize({ fit: "inside", width: 1800, height: 1800, withoutEnlargement: true })
      .webp({ quality: 82, effort: 4 })
      .toBuffer({ resolveWithObject: true });
    return { bytes: output.data, ext: ".webp", width: output.info.width, height: output.info.height };
  } catch {
    throw new InputError("Choose a valid JPEG, PNG, WebP, AVIF or GIF within the image size limits.");
  }
}
export async function ingest(buffer: Buffer, fields: Details) {
  if (!buffer.length || buffer.length > maxBytes) throw new InputError("Choose an image up to 15 MB.");
  const { bytes, ext, width, height } = await prepare(buffer);
  const digest = createHash("sha256").update(buffer).digest("hex");
  const name = randomUUID() + ext;
  const dir = getUploadDir();
  await fs.mkdir(dir, { recursive: true });
  const file = path.join(/* turbopackIgnore: true */ dir, name);
  await fs.writeFile(file, bytes, { flag: "wx" });
  let keep = false;
  try {
    const result = insertImage({ ...fields, imagePath: "/uploads/" + name, width, height }, digest);
    keep = !result.duplicate;
    return result;
  } finally {
    if (!keep) await fs.unlink(file);
  }
}
