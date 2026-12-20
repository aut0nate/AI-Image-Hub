import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import sharp from "sharp";
import { generationOptions, uploadChoices } from "../lib/generation-options";
import {
  generationHistory,
  studioSettings,
  saveStudioSettings,
  getImages,
  getImage,
  updateImage,
  isPublished,
  deleteImageRecord,
  studioImages,
} from "../lib/db";
import { analyseUpload } from "../lib/upload-suggestions";
import { receiveUpload } from "../lib/studio-upload";
import { details, ingest, maxBytes } from "../lib/ingest";
import { matchPrompt, normaliseTags } from "../lib/matching";

test("Multi-word tags use hyphens while category names retain spaces", () => {
  assert.deepEqual(normaliseTags([" soft  light ", "Soft-Light", "black and white"]), ["soft-light", "black-and-white"]);
  const result = matchPrompt("Street photography with film grain");
  assert.ok(result.tags.includes("film-grain"));
  assert.ok(result.categories.includes("Street Photography"));
});

test("Only labelled metadata identifies the model in a prompt", () => {
  const match = matchPrompt("Model: GPT Image 1.5\r\nCinematic photograph");
  assert.equal(match.provider, "OpenAI");
  assert.equal(match.model, "GPT Image 1.5");
  assert.equal(matchPrompt("A poster advertising GPT Image 2").model, "");
});

test("Manual uploads preserve original prompts, prevent duplicates and keep drafts private", async (t) => {
  const temp = await fs.mkdtemp(path.join(await fs.realpath(os.tmpdir()), "hub-tests-"));
  t.after(async () => {
    await fs.rm(temp, { recursive: true, force: true });
  });
  const database = "file:" + path.join(temp, "test.sqlite");
  const uploads = path.join(temp, "uploads");
  process.env.DATABASE_URL = database;
  process.env.UPLOAD_DIR = uploads;
  const image = await sharp({ create: { width: 48, height: 32, channels: 3, background: "#f0b023" } })
    .png()
    .toBuffer();
  const prompt = "  Cinematic cyberpunk city street\nwith neon fog.  ";
  const fields = details(
    {
      prompt,
      ...matchPrompt(prompt),
      model: "GPT Image 2",
      createdAt: new Date().toISOString(),
    },
    false,
  );
  const saved = await ingest(image, fields);
  const row = studioImages()[0];
  assert.equal(saved.id, row.id);
  assert.ok(!("title" in row));
  assert.equal(row.status, "Draft");
  assert.equal(row.provider, "OpenAI");
  assert.equal(row.originalPrompt, prompt);
  assert.ok(row.tags.includes("fog") && row.categories.includes("Cyberpunk"));
  assert.equal(isPublished(row.imagePath), false);
  assert.equal(getImages().length, 0);
  assert.equal((await ingest(image, fields)).duplicate, true);
  assert.equal(studioImages().length, 1);
  assert.equal((await fs.readdir(uploads)).length, 1);
  const edited = details(
    { ...fields, prompt: "Edited", categories: ["Photography", "Fantasy", "fantasy"] },
    true,
  );
  assert.equal(updateImage(row.id, edited, row.updatedAt), 1);
  assert.equal(getImage(row.id)?.originalPrompt, prompt);
  assert.ok(isPublished(row.imagePath));
  assert.deepEqual(getImages()[0].categories, ["Photography", "Fantasy"]);
  assert.ok(!("originalPrompt" in getImages()[0]));
  const first = { provider: "OpenAI", model: "GPT Image 2" };
  const custom = { provider: "Example Studio", model: "Sample 1" };
  assert.deepEqual(generationHistory(), [first]);
  assert.equal(updateImage(row.id, { ...edited, ...custom }, "stale"), 0);
  assert.deepEqual(generationHistory(), [first]);
  assert.equal(updateImage(row.id, { ...edited, ...custom }, getImage(row.id)!.updatedAt), 1);
  assert.deepEqual(generationHistory(), [custom, first]);
  assert.equal((await ingest(image, fields)).duplicate, true);
  assert.deepEqual(generationHistory(), [custom, first]);
  assert.equal(deleteImageRecord(row.id, getImage(row.id)!.updatedAt), 1);
  assert.deepEqual(generationHistory(), [custom, first]);
  await ingest(image, fields);
  assert.deepEqual(generationHistory(), [first, custom]);

  await t.test("Settings persist independently of images and protect against stale tabs", () => {
    const before = studioSettings();
    const original = studioImages();
    const pinned = { provider: "Google", model: "Nano Banana 2" };
    const next = { choices: [first, custom, pinned], fixed: pinned };
    assert.equal(saveStudioSettings(next, before), null);
    assert.deepEqual(studioSettings(), next);
    assert.deepEqual(studioImages(), original);
    assert.match(saveStudioSettings(before, before)!, /changed elsewhere/);
    assert.match(saveStudioSettings({ ...next, choices: [first] }, next)!, /available/);
    assert.match(
      saveStudioSettings({ ...next, choices: [first, pinned, { ...first, model: "gpt image 2" }] }, next)!,
      /unique/,
    );
    const current = studioImages()[0];
    assert.equal(updateImage(current.id, { ...fields, ...custom }, current.updatedAt), 1);
    const history = uploadChoices(studioSettings());
    const blank = { provider: "", model: "" };
    assert.equal(generationOptions(history, blank, blank, {}).model, pinned.model);
    assert.equal(generationOptions(history, first, blank, {}).model, first.model);
    const recent = studioSettings();
    assert.equal(saveStudioSettings({ ...recent, fixed: null }, recent), null);
    assert.deepEqual(uploadChoices(studioSettings())[0], custom);
    const updated = studioImages();
    assert.equal(saveStudioSettings({ choices: [first], fixed: null }, studioSettings()), null);
    assert.deepEqual(studioSettings().choices, [first]);
    assert.deepEqual(studioImages(), updated);
  });

  await t.test(
    "Multipart inspection and draft creation preserve privacy, prompts and duplicate checks",
    async () => {
      const file = await sharp({ create: { width: 50, height: 30, channels: 3, background: "blue" } })
        .png()
        .toBuffer();
      const send = (intent: string, category = true) => {
        const form = new FormData();
        form.set("image", new Blob([new Uint8Array(file)], { type: "image/png" }), "Test image.png");
        for (const [key, value] of Object.entries({ ...first, prompt, intent, date: "2026-01-01" }))
          form.set(key, value);
        if (category) form.set("categories", "Illustration");
        return receiveUpload(
          new Request("https://example.test/admin/uploads", { method: "POST", body: form }),
        );
      };
      const count = studioImages().length;
      assert.equal((await send("inspect")).status, 200);
      assert.equal((await send("publish", false)).status, 422);
      assert.equal((await send("unexpected")).status, 400);
      assert.equal(studioImages().length, count);
      assert.equal((await send("draft")).status, 201);
      assert.equal((await send("draft")).status, 409);
      const draft = studioImages().find((i) => i.width === 50)!;
      assert.equal(draft.status, "Draft");
      assert.equal(draft.originalPrompt, prompt);
      assert.equal(isPublished(draft.imagePath), false);
    },
  );
});

test("Automatic labels use a stripped preview only with consent and preserve local hints on failure", async (t) => {
  const file = await sharp({ create: { width: 1000, height: 500, channels: 3, background: "blue" } })
    .withXmp('<x:xmpmeta xmlns:x="adobe:ns:meta/"><AIModel>GPT Image 1.5</AIModel></x:xmpmeta>')
    .jpeg()
    .toBuffer();
  const previous = process.env.OPENAI_API_KEY;
  process.env.OPENAI_API_KEY = "test-only";
  t.after(() => {
    if (previous === undefined) delete process.env.OPENAI_API_KEY;
    else process.env.OPENAI_API_KEY = previous;
  });
  let calls = 0;
  t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    calls++;
    assert.equal(url, "https://api.openai.com/v1/responses");
    const body = JSON.parse(String(init.body));
    assert.equal(body.store, false);
    const img = Buffer.from(body.input[0].content[0].image_url.split(",")[1], "base64");
    const info = await sharp(img).metadata();
    assert.equal(info.width, 512);
    assert.equal(info.xmp, undefined);
    if (calls === 2) return new Response("", { status: 429 });
    return Response.json({
      output: [
        {
          type: "message",
          content: [
            {
              text: JSON.stringify({
                categories: ["Abstract", "Painting"],
                tags: ["Blue", "blue", "colour"],
              }),
            },
          ],
        },
      ],
    });
  });
  const local = await analyseUpload(file, "test.jpg", false);
  assert.equal(local.provider, "OpenAI");
  assert.equal(local.model, "GPT Image 1.5");
  assert.equal(calls, 0);
  const ai = await analyseUpload(file, "test.jpg", true);
  assert.deepEqual(ai.tags, ["Blue", "colour"]);
  assert.deepEqual(ai.categories, ["Abstract", "Painting"]);
  const limited = await analyseUpload(file, "test.jpg", true);
  assert.equal(limited.provider, "OpenAI");
  assert.match(limited.message, /unavailable/);
  assert.equal(calls, 2);
});

test("Saved pairs fill gaps without overriding file metadata, prompt hints or manual selections", () => {
  const a = { provider: "OpenAI", model: "GPT Image 2" };
  const b = { provider: "Google", model: "Nano Banana 2" };
  const c = { provider: "OpenAI", model: "GPT Image 1" };
  const blank = { provider: "", model: "" };
  const history = [{ provider: "Unknown", model: "Flux" }, a, b, c];
  const defaults = generationOptions(history, blank, blank, {});
  assert.equal(defaults.provider, a.provider);
  assert.equal(defaults.model, a.model);
  assert.deepEqual(defaults.models, [a.model, c.model]);
  assert.equal(generationOptions(history, b, c, {}).model, b.model);
  assert.equal(generationOptions(history, blank, c, {}).model, c.model);
  assert.equal(generationOptions(history, { ...b, model: "" }, a, {}).model, b.model);
  assert.equal(generationOptions(history, { ...c, provider: "" }, blank, {}).provider, a.provider);
  assert.equal(generationOptions(history, a, blank, b).model, b.model);
  assert.equal(generationOptions(history, a, blank, { provider: "Google" }).model, b.model);
  assert.equal(generationOptions(history, blank, blank, { provider: "New" }).model, "");
  assert.equal(generationOptions(history, blank, blank, blank).model, "");
  assert.equal(generationOptions([], blank, blank, {}).provider, "");
});

test("Uploads reject oversized files and invalid multipart bodies", async () => {
  const form = new FormData();
  form.set("image", new Blob([new Uint8Array(maxBytes + 1)]), "large.png");
  const request = (body: BodyInit) =>
    new Request("https://example.test/admin/uploads", { method: "POST", body });
  assert.equal((await receiveUpload(request(form))).status, 413);
  assert.equal((await receiveUpload(request("invalid"))).status, 415);
  const broken = request("no boundary");
  broken.headers.set("content-type", "multipart/form-data; boundary=missing");
  assert.equal((await receiveUpload(broken)).status, 400);
});
