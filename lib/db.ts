import Database from "better-sqlite3";
import fs from "node:fs";
import path from "node:path";
import { metadata } from "./matching";
import { sameName, validPair, type StudioSettings, type Generation } from "./generation-options";
import { z } from "zod";
import { randomUUID } from "node:crypto";
import { getDatabasePath } from "./env";
import type { GalleryImage, ImageInput, StudioImage, Details } from "./types";

let db: Database.Database | undefined;

function openDb() {
  if (db) {
    return db;
  }

  const databasePath = getDatabasePath();
  fs.mkdirSync(path.dirname(databasePath), { recursive: true });
  const conn = new Database(databasePath);
  conn.pragma("journal_mode = WAL");
  conn.exec(`
    CREATE TABLE IF NOT EXISTS images (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      prompt TEXT NOT NULL,
      provider TEXT NOT NULL DEFAULT 'Unknown',
      model TEXT NOT NULL,
      category TEXT NOT NULL,
      notes TEXT,
      imagePath TEXT NOT NULL,
      width INTEGER NOT NULL,
      height INTEGER NOT NULL,
      createdAt TEXT NOT NULL,
      updatedAt TEXT NOT NULL
    );
  `);

  conn
    .transaction(() => {
      const columns = conn.prepare("PRAGMA table_info(images)").all() as { name: string }[];
      const additions = {
        provider: "TEXT NOT NULL DEFAULT 'Unknown'",
        categories: "TEXT",
        tags: "TEXT NOT NULL DEFAULT '[]'",
        status: "TEXT NOT NULL DEFAULT 'Published'",
        originalPrompt: "TEXT",
        digest: "TEXT",
      };
      for (const [name, type] of Object.entries(additions)) {
        if (!columns.some((c) => c.name === name))
          conn.exec("ALTER TABLE images ADD COLUMN " + name + " " + type);
      }
      conn.exec("CREATE UNIQUE INDEX IF NOT EXISTS image_digest ON images(digest)");
      // Remember successful saves atomically, even if the image is later removed.
      // Initialise from image dates so bulk edits do not change the starting default.
      if (
        !conn.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='generation_choices'").get()
      ) {
        conn.exec(`
          CREATE TABLE generation_choices (
            sequence INTEGER PRIMARY KEY,
            provider TEXT NOT NULL COLLATE NOCASE,
            model TEXT NOT NULL COLLATE NOCASE,
            UNIQUE(provider,model)
          );
          INSERT OR REPLACE INTO generation_choices(provider,model)
            SELECT provider,model FROM images ORDER BY createdAt,rowid;
          CREATE TRIGGER remember_upload AFTER INSERT ON images
          BEGIN
            INSERT OR REPLACE INTO generation_choices(provider,model) VALUES (NEW.provider,NEW.model);
          END;
          CREATE TRIGGER remember_generation_edit AFTER UPDATE OF provider,model ON images
          WHEN NEW.provider <> OLD.provider OR NEW.model <> OLD.model
          BEGIN
            INSERT OR REPLACE INTO generation_choices(provider,model) VALUES (NEW.provider,NEW.model);
          END;
        `);
      }
      conn.exec(`CREATE TABLE IF NOT EXISTS studio_defaults (
        id INTEGER PRIMARY KEY CHECK(id = 1), provider TEXT, model TEXT
      )`);
    })
    .immediate();
  db = conn;
  return db;
}

type Row = Omit<StudioImage, "categories" | "tags" | "originalPrompt"> & {
  categories: string | null;
  tags: string;
  originalPrompt: string | null;
};
function publicFields(row: Row): GalleryImage {
  const { id, title, prompt, provider, model, category, imagePath, width, height, createdAt, updatedAt } =
    row;
  return {
    id,
    title,
    prompt,
    provider,
    model,
    category,
    imagePath,
    width,
    height,
    createdAt,
    updatedAt,
    categories: row.categories ? JSON.parse(row.categories) : [category],
    tags: JSON.parse(row.tags),
  };
}
function studioFields(row: Row): StudioImage {
  return {
    ...publicFields(row),
    status: row.status,
    originalPrompt: row.originalPrompt ?? row.prompt,
  };
}
const order = " ORDER BY date(createdAt) DESC, datetime(createdAt) DESC, title ASC";
export function getImages() {
  return (
    openDb()
      .prepare("SELECT * FROM images WHERE status='Published'" + order)
      .all() as Row[]
  ).map(publicFields);
}
export function generationHistory() {
  const pairs = openDb()
    .prepare("SELECT provider,model FROM generation_choices ORDER BY sequence DESC")
    .all() as Generation[];
  return pairs.map(({ provider, model }) => metadata(provider, model));
}
export function studioImages() {
  return (
    openDb()
      .prepare("SELECT * FROM images" + order)
      .all() as Row[]
  ).map(studioFields);
}
export function getImage(id: string) {
  const row = openDb().prepare("SELECT * FROM images WHERE id=?").get(id) as Row | undefined;
  return row ? studioFields(row) : null;
}
export function isPublished(imagePath: string) {
  return !!openDb().prepare("SELECT 1 FROM images WHERE imagePath=? AND status='Published'").get(imagePath);
}
export function ranked(values: string[]) {
  const counts = new Map<string, number>();
  for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1);
  return [...counts.keys()].sort((a, b) => counts.get(b)! - counts.get(a)! || a.localeCompare(b, "en-GB"));
}
function fields(input: Details) {
  return {
    ...input,
    category: input.categories[0] ?? "",
    categories: JSON.stringify(input.categories),
    tags: JSON.stringify(input.tags),
    updatedAt: new Date().toISOString(),
  };
}
export function insertImage(input: ImageInput, digest: string) {
  const id = randomUUID();
  const result = openDb()
    .prepare(
      `INSERT INTO images
    (id,title,prompt,originalPrompt,provider,model,category,categories,tags,status,imagePath,width,height,createdAt,updatedAt,digest)
    VALUES (@id,@title,@prompt,@prompt,@provider,@model,@category,@categories,@tags,@status,@imagePath,@width,@height,@createdAt,@updatedAt,@digest)
    ON CONFLICT(digest) DO NOTHING`,
    )
    .run({ ...fields(input), id, digest });
  if (result.changes) return { id, duplicate: false };
  const row = openDb().prepare("SELECT id FROM images WHERE digest=?").get(digest) as { id: string };
  return { id: row.id, duplicate: true };
}
export function updateImage(id: string, input: Details, version: string) {
  return openDb()
    .prepare(
      `UPDATE images SET title=@title,originalPrompt=coalesce(originalPrompt,prompt),prompt=@prompt,
    provider=@provider,model=@model,category=@category,categories=@categories,tags=@tags,status=@status,
    createdAt=@createdAt,updatedAt=@updatedAt WHERE id=@id AND updatedAt=@version`,
    )
    .run({ ...fields(input), id, version }).changes;
}
export function deleteImageRecord(id: string, version: string) {
  return openDb().prepare("DELETE FROM images WHERE id=? AND updatedAt=?").run(id, version).changes;
}

// Keep catalogue changes separate from the metadata recorded on each image.
export function studioSettings(): StudioSettings {
  const row = openDb().prepare("SELECT provider, model FROM studio_defaults WHERE id=1").get() as
    Generation | undefined;
  const choices: Generation[] = [];
  for (const pair of generationHistory()) {
    if (!pair.provider) continue;
    pair.provider = pair.provider.replace(/\s+/g, " ");
    pair.model = pair.model.replace(/\s+/g, " ");
    const provider = choices.find((c) => sameName(c.provider, pair.provider))?.provider ?? pair.provider;
    if (!choices.some((c) => c.provider === provider && sameName(c.model, pair.model)))
      choices.push({ ...pair, provider });
  }
  // Offer the original starter providers until the owner first saves the catalogue.
  if (!row)
    for (const provider of ["OpenAI", "Google"]) {
      if (!choices.some((c) => sameName(provider, c.provider))) choices.push({ provider, model: "" });
    }
  // Saving an upload may change capitalisation without changing the fixed choice.
  const fixed = row?.provider
    ? (choices.find((c) => sameName(c.provider, row.provider) && sameName(c.model, row.model)) ?? null)
    : null;
  return { choices, fixed };
}

const pairSchema = z.object({
  provider: z.string().trim().min(1).max(200),
  model: z.string().trim().max(200),
});
const settingsSchema = z.object({ choices: z.array(pairSchema), fixed: pairSchema.nullable() });

export function saveStudioSettings(input: unknown, previous: StudioSettings) {
  const parsed = settingsSchema.safeParse(input);
  if (!parsed.success) return "Check the names. Each must be 200 characters or fewer.";
  const { choices, fixed } = parsed.data;
  const providers = new Map<string, string>();
  const seen = new Set<string>();
  for (const pair of choices) {
    pair.provider = metadata(pair.provider).provider;
    const key = pair.provider.toLowerCase();
    const id = JSON.stringify([key, pair.model.toLowerCase()]);
    if (seen.has(id) || (providers.has(key) && providers.get(key) !== pair.provider))
      return "Use distinct provider names and unique models within each provider.";
    seen.add(id);
    providers.set(key, pair.provider);
  }
  if (
    fixed &&
    (!validPair(fixed) || !choices.some((c) => c.provider === fixed.provider && c.model === fixed.model))
  )
    return "Choose an available provider and model.";
  const conn = openDb();
  return conn
    .transaction(() => {
      const current = studioSettings();
      if (JSON.stringify(current) !== JSON.stringify(previous))
        return "Studio choices changed elsewhere. Reload before saving.";
      conn.exec("DELETE FROM generation_choices");
      const add = conn.prepare("INSERT INTO generation_choices(provider,model) VALUES (?,?)");
      for (const pair of choices.reverse()) add.run(pair.provider, pair.model);
      conn
        .prepare("INSERT OR REPLACE INTO studio_defaults(id,provider,model) VALUES (1,?,?)")
        .run(fixed?.provider ?? null, fixed?.model ?? null);
      return null;
    })
    .immediate();
}
