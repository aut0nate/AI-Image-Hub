"use client";
import { Check, ImagePlus, Sparkles, Trash2, X } from "lucide-react";
import { useState, useEffect, useRef } from "react";
import { deleteImageAction, saveImageAction } from "@/lib/actions";
import { matchPrompt, labels, metadata, promptMetadata } from "@/lib/matching";
import { generationOptions, sameName, type Generation } from "@/lib/generation-options";
import type { StudioImage } from "@/lib/types";

class UploadError extends Error {}

async function postUpload(form: FormData) {
  const response = await fetch("/admin/uploads", {
    method: "POST",
    headers: { "X-Studio-Upload": "1" },
    body: form,
    redirect: "error",
  });
  if (response.status === 401) throw new UploadError("Sign in to Studio again in a new tab, then retry.");
  if (response.status === 413) throw new UploadError("Choose an image up to 15 MB.");
  if (response.status === 403) throw new UploadError("Upload blocked. Check your access to Studio.");
  if (!response.headers.get("content-type")?.includes("application/json"))
    throw new UploadError("Studio did not receive a valid upload response. Try again.");
  const result = await response.json();
  if (!response.ok) throw new UploadError(result.error || "The upload failed. Try again.");
  return result;
}

function Chips({
  name,
  values,
  choices,
  onChange,
}: {
  name: "categories" | "tags";
  values: string[];
  choices: string[];
  onChange: (values: string[]) => void;
}) {
  const label = name === "categories" ? "category" : "tag";
  const [entry, setEntry] = useState("");
  function add() {
    if (entry.trim()) onChange(labels([...values, ...entry.split(",")]));
    setEntry("");
  }
  return (
    <div>
      <label htmlFor={name}>{name === "categories" ? "Categories" : "Tags"}</label>
      <div className={"chips " + (name === "categories" ? "cats" : "")}>
        {values.map((v) => (
          <button
            type="button"
            className="chip"
            key={v}
            aria-label={"Remove " + v}
            onClick={() => onChange(values.filter((t) => t !== v))}
          >
            {v}
            <X />
          </button>
        ))}
        <input
          id={name}
          name={name}
          className="addinput"
          placeholder={"+ Add " + label}
          value={entry}
          list={name + "-options"}
          onChange={(e) => setEntry(e.target.value)}
          onBlur={add}
          onKeyDown={(e) => {
            if (!e.nativeEvent.isComposing && (e.key === "Enter" || e.key === ",")) {
              e.preventDefault();
              add();
            }
          }}
        />
        <datalist id={name + "-options"}>
          {labels(choices)
            .filter((v) => !values.includes(v))
            .map((v) => (
              <option key={v}>{v}</option>
            ))}
        </datalist>
      </div>
    </div>
  );
}
function GenerationField({
  name,
  value,
  options,
  onChange,
}: {
  name: "provider" | "model";
  value: string;
  options: string[];
  onChange: (value: string) => void;
}) {
  const [adding, setAdding] = useState(false);
  const label = name === "provider" ? "Provider" : "Model";
  const [prior, setPrior] = useState("");
  function finish() {
    onChange(value.trim() || prior);
    setAdding(false);
  }
  return (
    <div className="generation-field">
      <div className="bar">
        <label htmlFor={name}>{label}</label>
        <button
          type="button"
          className="tiny"
          aria-label={adding ? "Finish Adding " + label : "Add " + label}
          onClick={() => {
            if (adding) return finish();
            setPrior(value);
            onChange("");
            setAdding(true);
          }}
        >
          {adding ? "Done" : "+ Add"}
        </button>
      </div>
      {adding ? (
        <input
          id={name}
          name={name}
          className="field"
          autoFocus
          maxLength={200}
          placeholder={"New " + name}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.nativeEvent.isComposing) {
              e.preventDefault();
              finish();
            }
          }}
          value={value}
          onChange={(e) => onChange(e.target.value)}
        />
      ) : (
        <select
          id={name}
          name={name}
          className="field"
          value={value}
          onChange={(e) => onChange(e.target.value)}
        >
          <option value="">Choose {name}</option>
          {options.map((v) => (
            <option key={v} value={v}>
              {v}
            </option>
          ))}
        </select>
      )}
    </div>
  );
}
export function ImageForm({
  image,
  auto,
  setAuto,
  images,
  history,
  close,
}: {
  auto: boolean;
  setAuto: (value: boolean) => void;
  image?: StudioImage;
  images: StudioImage[];
  history: Generation[];
  close: (message?: string) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [file, setFile] = useState<File>();
  const [src, setSrc] = useState(image?.imagePath);
  const [manual, setManual] = useState<Partial<Generation>>(
    image ? metadata(image.provider, image.model) : {},
  );
  const [detected, setDetected] = useState(metadata());
  const [prompt, setPrompt] = useState(image?.prompt ?? "");
  const hints = image ? metadata() : promptMetadata(prompt);
  const choices = generationOptions(history, detected, hints, manual);
  const { provider, model } = choices;
  const [cats, setCats] = useState(image?.categories ?? []);
  const [tags, setTags] = useState(image?.tags ?? []);
  const [matched, setMatched] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const published = image?.status === "Published";
  useEffect(() => {
    const node = dialog.current!;
    node.showModal();
    return () => node.close();
  }, []);
  useEffect(() => {
    if (src?.startsWith("blob:")) return () => URL.revokeObjectURL(src);
  }, [src]);

  const [checking, setChecking] = useState(false);
  const [feedback, setFeedback] = useState("");
  const request = useRef(0);
  const previous = useRef({ categories: [] as string[], tags: [] as string[] });
  async function inspect(upload: File, enabled: boolean) {
    const id = ++request.current;
    setChecking(true);
    setFeedback(enabled ? "Suggesting categories and tags…" : "Checking file details…");
    try {
      const form = new FormData();
      form.set("intent", "inspect");
      form.set("image", upload);
      form.set("autoTag", String(enabled));
      const result = await postUpload(form);
      if (request.current !== id) return;
      setDetected({ provider: result.provider, model: result.model });
      setCats((v) => labels([...v, ...result.categories]));
      setTags((v) => labels([...v, ...result.tags]));
      previous.current = result;
      setFeedback(result.message);
    } catch (error) {
      if (request.current === id)
        setFeedback(
          error instanceof UploadError
            ? error.message
            : "Could not read suggestions. You can enter the details manually.",
        );
    } finally {
      if (request.current === id) setChecking(false);
    }
  }
  function choose(f?: File) {
    if (!f || image) return;
    if (!/^image\/(png|webp|jpeg|avif|gif)$/.test(f.type) || f.size > 15 * 1024 * 1024) {
      setError("Choose a JPG, PNG, WebP, AVIF or GIF up to 15 MB.");
      return;
    }
    const old = previous.current;
    if (file) {
      setDetected(metadata());
      setCats(cats.filter((v) => !old.categories.includes(v)));
      setTags(tags.filter((v) => !old.tags.includes(v)));
    }
    void inspect(f, auto);
    setSrc(URL.createObjectURL(f));
    setFile(f);
    setError("");
  }
  function suggest() {
    const result = matchPrompt(prompt);
    setCats(labels([...cats, ...result.categories]));
    setTags(labels([...tags, ...result.tags]));
    setMatched(
      result.categories.length +
        " categories and " +
        result.tags.length +
        " tags matched locally. Remove any that do not fit.",
    );
  }
  async function act(data: FormData, remove = false) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      if (file) data.set("image", file);
      for (const [key, values] of [
        ["categories", cats],
        ["tags", tags],
      ] as const) {
        const extra = String(data.get(key) || "").split(",");
        data.delete(key);
        for (const v of labels([...values, ...extra])) data.append(key, v);
      }
      if (image) {
        data.set("id", image.id);
        data.set("version", image.updatedAt);
      }
      let issue: string | null = null;
      if (image) {
        issue = remove ? await deleteImageAction(image.id, image.updatedAt) : await saveImageAction(data);
      } else {
        const result = await postUpload(data);
        if (result.saved !== true)
          throw new UploadError("Studio did not confirm the save. Check your library.");
      }
      if (issue) setError(issue);
      else
        close(
          remove
            ? "Image deleted"
            : published
              ? "Changes saved"
              : data.get("intent") === "publish"
                ? "Image published"
                : "Draft saved",
        );
    } catch (error) {
      setError(
        error instanceof UploadError ? error.message : "Could not save. Check the connection and try again.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <dialog
      ref={dialog}
      aria-labelledby="editor-title"
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) close();
      }}
      onPaste={(e) => {
        if (!image && e.clipboardData.files.length) {
          e.preventDefault();
          choose(e.clipboardData.files[0]);
        }
      }}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          act(new FormData(e.currentTarget, (e.nativeEvent as SubmitEvent).submitter));
        }}
      >
        <div className="bar dialogtop">
          <div>
            <div className="src">
              {image
                ? "Library · " + (image.status === "Needs review" ? "Needs Review" : image.status)
                : "Manual Upload"}
            </div>
            <h2 id="editor-title">{!image ? "Upload Image" : "Image Details"}</h2>
          </div>
          <button
            type="button"
            disabled={busy}
            className="round"
            aria-label="Close Editor"
            onClick={() => close()}
          >
            <X />
          </button>
        </div>
        <div className="split">
          <div
            className="visual"
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              choose(e.dataTransfer.files[0]);
            }}
          >
            {src && <img src={src} alt="Image preview" />}
            {image ? (
              <small>
                {image.width} × {image.height} px
              </small>
            ) : (
              <>
                <input
                  id="upload"
                  className="sr"
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/avif,image/gif"
                  onChange={(e) => choose(e.target.files?.[0])}
                />
                <label htmlFor="upload" className={src ? "replace" : "drop"}>
                  {src ? (
                    "Replace Image"
                  ) : (
                    <>
                      <ImagePlus />
                      Choose an Image<small>Drop or paste a file here · 15 MB max</small>
                    </>
                  )}
                </label>
                <div className="auto-tags">
                  <label>
                    <input
                      type="checkbox"
                      checked={auto}
                      disabled={checking || busy}
                      onChange={(e) => {
                        const on = e.target.checked;
                        setAuto(on);

                        if (on && file) void inspect(file, true);
                      }}
                    />
                    Auto-Tag with OpenAI
                  </label>
                  <p className="match">
                    {auto
                      ? "Choosing an image sends a resized copy to OpenAI and uses API credit. Your prompt stays local."
                      : "Image tagging is off. You can still match the prompt locally."}
                  </p>
                  <p role="status" className="match">
                    {feedback}
                  </p>
                </div>
              </>
            )}
          </div>
          <div className="details">
            <label>
              Title
              <input
                name="title"
                maxLength={200}
                className="field"
                placeholder="Leave blank to use the prompt"
                defaultValue={image?.title}
              />
            </label>
            <div>
              <div className="bar">
                <label htmlFor="prompt">Prompt</label>
                <button type="button" className="tiny" onClick={suggest}>
                  <Sparkles />
                  Match Locally
                </button>
              </div>
              <textarea
                required
                maxLength={50000}
                name="prompt"
                className="field"
                id="prompt"
                placeholder="Paste the original prompt…"
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                onBlur={() => {
                  if (!image && prompt.trim() && !matched) suggest();
                }}
              />
              <p className="match" role="status">
                {matched || "Match categories, tags and labelled model details locally."}
              </p>
              {image && prompt !== image.originalPrompt && (
                <details>
                  <summary>Original Prompt</summary>
                  <p className="original">{image.originalPrompt}</p>
                  <button type="button" className="tiny" onClick={() => setPrompt(image.originalPrompt)}>
                    Restore Original
                  </button>
                </details>
              )}
            </div>
            <div>
              <div className="pair">
                <GenerationField
                  name="provider"
                  value={provider}
                  options={choices.providers}
                  onChange={(v) =>
                    setManual(sameName(v, provider) ? { ...manual, provider: v } : { provider: v })
                  }
                />
                <GenerationField
                  key={provider}
                  name="model"
                  value={model}
                  options={choices.models}
                  onChange={(v) => setManual({ provider, model: v })}
                />
              </div>
              <p className="match" role="status">
                {choices.usingHistory ? "Using your Studio defaults for missing details. " : ""}
                New options are remembered when you save.
              </p>
            </div>
            <Chips
              name="categories"
              values={cats}
              onChange={setCats}
              choices={images.flatMap((i) => i.categories)}
            />
            <Chips name="tags" values={tags} onChange={setTags} choices={images.flatMap((i) => i.tags)} />
            <label>
              Image Date
              <input
                type="date"
                className="field"
                name="date"
                required
                defaultValue={image?.createdAt.slice(0, 10) ?? new Date().toISOString().slice(0, 10)}
              />
            </label>
          </div>
        </div>
        <div className="bottom">
          {error && <p role="alert">{error}</p>}
          <div className="bar">
            <div className="row">
              {image && (
                <button
                  type="button"
                  className="danger"
                  aria-label="Delete Image"
                  disabled={busy}
                  onClick={() => {
                    if (confirm("Permanently delete this image and its prompt?")) act(new FormData(), true);
                  }}
                >
                  <Trash2 />
                </button>
              )}
              <button type="button" disabled={busy} onClick={() => close()}>
                Cancel
              </button>
            </div>
            <div className="row">
              {!published && (
                <button disabled={busy || checking} className="btn" name="intent" value="draft">
                  Save Draft
                </button>
              )}
              <button disabled={busy || checking} className="btn primary" name="intent" value="publish">
                <Check />
                {busy ? "Saving…" : published ? "Save Changes" : "Publish"}
              </button>
            </div>
          </div>
        </div>
      </form>
    </dialog>
  );
}
