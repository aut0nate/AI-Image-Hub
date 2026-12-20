"use client";
import { Check, ImagePlus, Sparkles, Trash2, X } from "lucide-react";
import { useState, useEffect, useRef } from "react";
import { deleteImageAction, saveImageAction, suggestUploadAction } from "@/lib/actions";
import { matchPrompt, labels, metadata } from "@/lib/matching";
import type { StudioImage } from "@/lib/types";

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
export function ImageForm({
  image,
  auto,
  setAuto,
  images,
  close,
}: {
  auto: boolean;
  setAuto: (value: boolean) => void;
  image?: StudioImage;
  images: StudioImage[];
  close: (message?: string) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [file, setFile] = useState<File>();
  const [src, setSrc] = useState(image?.imagePath);
  const [provider, setProvider] = useState(metadata(image?.provider, image?.model).provider);
  const [model, setModel] = useState(image?.model ?? "");
  const [prompt, setPrompt] = useState(image?.prompt ?? "");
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
  const previous = useRef({ provider: "", model: "", categories: [] as string[], tags: [] as string[] });
  async function inspect(upload: File, enabled: boolean) {
    const id = ++request.current;
    setChecking(true);
    setFeedback(enabled ? "Suggesting categories and tags…" : "Checking file details…");
    try {
      const result = await suggestUploadAction(upload, enabled);
      if (request.current !== id) return;
      setProvider((v) => v || result.provider);
      setModel((v) => v || result.model);
      setCats((v) => labels([...v, ...result.categories]));
      setTags((v) => labels([...v, ...result.tags]));
      previous.current = result;
      setFeedback(
        [
          result.message,
          result.model
            ? "Check the suggested provider and model."
            : result.provider
              ? "Check the provider and add the model."
              : "No model found. Choose one or paste a labelled prompt.",
        ].join(" "),
      );
    } catch {
      if (request.current === id)
        setFeedback("Could not read suggestions. You can enter the details manually.");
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
      if (provider === old.provider) setProvider("");
      if (model === old.model) setModel("");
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
    if (!model && result.model) setModel(result.model);
    if (!provider) setProvider(model ? metadata("", model).provider : result.provider);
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
      const issue =
        remove && image ? await deleteImageAction(image.id, image.updatedAt) : await saveImageAction(data);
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
    } catch {
      setError("Could not save. Check the connection and try again.");
    } finally {
      setBusy(false);
    }
  }
  const suggestions = images.filter((i) => !provider || metadata(i.provider).provider === provider);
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
            <div className="src">{image ? "Library · " + image.status : "Manual upload"}</div>
            <h2 id="editor-title">{!image ? "Upload image" : "Image details"}</h2>
          </div>
          <button
            type="button"
            disabled={busy}
            className="round"
            aria-label="Close editor"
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
                    "Replace image"
                  ) : (
                    <>
                      <ImagePlus />
                      Choose an image<small>Drop or paste a file here · 15 MB max</small>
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
                    Auto-tag with OpenAI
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
                  Match locally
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
                  <summary>Original prompt</summary>
                  <p className="original">{image.originalPrompt}</p>
                  <button type="button" className="tiny" onClick={() => setPrompt(image.originalPrompt)}>
                    Restore original
                  </button>
                </details>
              )}
            </div>
            <div className="pair">
              <label>
                Provider
                <input
                  className="field"
                  list="providers"
                  name="provider"
                  placeholder="Choose or type"
                  value={provider}
                  onChange={(e) => setProvider(e.target.value)}
                />
                <datalist id="providers">
                  {labels(["OpenAI", "Google", ...images.map((i) => metadata(i.provider).provider)]).map(
                    (v) => (
                      <option key={v}>{v}</option>
                    ),
                  )}
                </datalist>
              </label>
              <label>
                Model
                <input
                  className="field"
                  list="models"
                  name="model"
                  placeholder="Choose or type"
                  value={model}
                  onChange={(e) => setModel(e.target.value)}
                  onBlur={() => {
                    if (!provider) setProvider(metadata("", model).provider);
                  }}
                />
                <datalist id="models">
                  {labels(suggestions.map((i) => i.model)).map((v) => (
                    <option key={v}>{v}</option>
                  ))}
                </datalist>
              </label>
            </div>
            <Chips
              name="categories"
              values={cats}
              onChange={setCats}
              choices={images.flatMap((i) => i.categories)}
            />
            <Chips name="tags" values={tags} onChange={setTags} choices={images.flatMap((i) => i.tags)} />
            <label>
              Image date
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
                  aria-label="Delete image"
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
                  Save draft
                </button>
              )}
              <button disabled={busy || checking} className="btn primary" name="intent" value="publish">
                <Check />
                {busy ? "Saving…" : published ? "Save changes" : "Publish"}
              </button>
            </div>
          </div>
        </div>
      </form>
    </dialog>
  );
}
