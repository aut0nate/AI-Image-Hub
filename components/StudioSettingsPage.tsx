"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { ArrowLeft, Check, ChevronDown, Pencil, Plus, Trash2, X } from "lucide-react";
import { saveSettingsAction } from "@/lib/actions";
import { sameName, validPair, type StudioSettings, type Generation } from "@/lib/generation-options";
import { labels, metadata } from "@/lib/matching";
import "./studio.css";
import "./settings.css";

type Editor = { kind: "provider" | "model"; provider: string; model?: string };

export function StudioSettingsPage({ initial }: { initial: StudioSettings }) {
  const [settings, setSettings] = useState(initial);
  const [editor, setEditor] = useState<Editor>();
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const [pending, start] = useTransition();
  const { choices, fixed } = settings;
  const providers = labels(choices.map((c) => c.provider));
  const available = choices.filter(validPair);
  const selected = fixed ?? available[0];
  const dirty = JSON.stringify(settings) !== JSON.stringify(initial);

  function change(next: StudioSettings) {
    setError("");
    setSaved(false);
    setEditor(undefined);
    setSettings({ choices: next.choices, fixed: next.fixed });
  }

  function edit(item: Editor) {
    setEditor(item);
    setError("");
    setSaved(false);
  }

  function apply(item: Editor, name: string) {
    const { kind, provider, model } = item;
    const isProvider = kind === "provider";
    const old = isProvider ? provider : model;
    const value = isProvider ? metadata(name).provider : name;
    const existing = isProvider
      ? providers
      : choices.filter((c) => c.provider === provider).map((c) => c.model);
    if (!value || existing.some((n) => n !== old && sameName(n, value))) {
      setError("Enter a unique " + kind + " name.");
      return;
    }
    if (!old) {
      change({
        fixed,
        choices: [...choices, { provider: isProvider ? value : provider, model: isProvider ? "" : value }],
      });
      return;
    }
    const rename = (pair: Generation) =>
      pair.provider === provider && (isProvider || pair.model === model) ? { ...pair, [kind]: value } : pair;
    const renamed = fixed && rename(fixed);
    if (renamed && !validPair(renamed)) {
      setError("Choose a different default before using this name.");
      return;
    }
    change({ choices: choices.map(rename), fixed: renamed });
  }

  function remove(provider: string, model?: string) {
    const match = (c: Generation) => c.provider === provider && (model === undefined || c.model === model);
    if (fixed && match(fixed)) {
      setError("Change your fixed default before removing it.");
      return;
    }
    const remaining = choices.filter((c) => !match(c));
    if (model && !remaining.some((c) => c.provider === provider)) remaining.push({ provider, model: "" });
    change({ choices: remaining, fixed });
  }

  function nameForm(item: Editor) {
    const current = item.kind === "provider" ? item.provider : item.model;
    const label = (current ? "Rename " : "New ") + item.kind;
    return (
      <form
        className="name-form"
        onSubmit={(event) => {
          event.preventDefault();
          apply(item, String(new FormData(event.currentTarget).get("name")).trim().replace(/\s+/g, " "));
        }}
      >
        <input
          aria-label={label}
          placeholder={label}
          name="name"
          defaultValue={current}
          autoFocus
          required
          maxLength={200}
        />
        <button className="round" aria-label={item.kind === "model" ? "Confirm Model" : "Confirm Provider"}>
          <Check size={17} />
        </button>
        <button
          className="round"
          type="button"
          aria-label="Cancel Name"
          onClick={() => {
            setEditor(undefined);
            setError("");
          }}
        >
          <X size={17} />
        </button>
      </form>
    );
  }

  function controls(provider: string, model?: string) {
    const kind = model ? "model" : "provider";
    const name = (model ? "Model" : "Provider") + " " + (model ?? provider);
    return (
      <div className="row">
        <button aria-label={"Rename " + name} title="Rename" onClick={() => edit({ kind, provider, model })}>
          <Pencil size={16} />
        </button>
        <button
          aria-label={"Remove " + name}
          title="Remove from List"
          onClick={() => remove(provider, model)}
        >
          <Trash2 size={16} />
        </button>
      </div>
    );
  }

  function save() {
    start(async () => {
      try {
        const message = await saveSettingsAction(settings, initial);
        setError(message ?? "");
        setSaved(!message);
      } catch {
        setError("Could not save settings. Reload and try again.");
      }
    });
  }

  return (
    <div className="studio">
      <div className="mast">
        <header>
          <Link className="brand" href="/admin">
            <img src="/brand/ai-art-hub-logo.png" alt="" />
            Studio
          </Link>
          <Link className="btn" href="/admin">
            <ArrowLeft size={16} />
            Library
          </Link>
        </header>
      </div>
      <main className="settings">
        <h1>Settings</h1>
        <fieldset disabled={pending}>
          <section>
            <h2>Upload Defaults</h2>
            <p>Studio fills in missing details after checking the image and prompt.</p>
            <div className="modes">
              <button aria-pressed={!fixed} onClick={() => change({ choices, fixed: null })}>
                Use Last Saved
              </button>
              <button
                aria-pressed={!!fixed}
                disabled={!available.length}
                onClick={() => change({ choices, fixed: selected })}
              >
                Use Fixed Defaults
              </button>
            </div>
            {selected ? (
              <div className="defaults">
                <label>
                  Provider
                  <select
                    disabled={!fixed}
                    value={selected.provider}
                    onChange={(e) =>
                      change({ choices, fixed: available.find((c) => c.provider === e.target.value)! })
                    }
                  >
                    {labels(available.map((c) => c.provider)).map((p) => (
                      <option key={p}>{p}</option>
                    ))}
                  </select>
                </label>
                <label>
                  Model
                  <select
                    disabled={!fixed}
                    value={selected.model}
                    onChange={(e) =>
                      change({ choices, fixed: { provider: selected.provider, model: e.target.value } })
                    }
                  >
                    {available
                      .filter((c) => c.provider === selected.provider)
                      .map((c) => (
                        <option key={c.model}>{c.model}</option>
                      ))}
                  </select>
                </label>
              </div>
            ) : null}
            <p>
              {!selected
                ? "Add a provider and model below to set defaults."
                : fixed
                  ? "Saving an image with a different model won’t change these defaults."
                  : "These choices follow your most recent saved provider and model."}
            </p>
          </section>
          <section>
            <div className="bar">
              <h2>Providers and Models</h2>
              <button className="add-option" onClick={() => edit({ kind: "provider", provider: "" })}>
                <Plus size={16} />
                Add Provider
              </button>
            </div>
            <p>Renaming or removing an option leaves existing images unchanged.</p>
            {editor?.provider === "" && nameForm(editor)}
            {providers.map((provider) => {
              const models = choices.filter((c) => c.provider === provider && c.model).map((c) => c.model);
              const active = editor?.provider === provider ? editor : undefined;
              return (
                <details
                  key={provider}
                  onToggle={(event) => {
                    if (!event.currentTarget.open && active) {
                      setEditor(undefined);
                      setError("");
                    }
                  }}
                >
                  <summary>
                    <ChevronDown size={17} />
                    <strong>{provider}</strong>
                    <span>
                      {models.length} {models.length === 1 ? "model" : "models"}
                    </span>
                  </summary>
                  {active?.kind === "provider" ? (
                    nameForm(active)
                  ) : (
                    <div className="entry">
                      <span>Provider Name</span>
                      {controls(provider)}
                    </div>
                  )}
                  {models.map((model) => (
                    <div key={model} className="entry">
                      {active?.model === model ? (
                        nameForm(active)
                      ) : (
                        <>
                          <span>{model}</span>
                          {controls(provider, model)}
                        </>
                      )}
                    </div>
                  ))}
                  {active?.kind === "model" && !active.model ? (
                    nameForm(active)
                  ) : (
                    <button className="add-option" onClick={() => edit({ kind: "model", provider })}>
                      <Plus size={16} />
                      Add Model
                    </button>
                  )}
                </details>
              );
            })}
          </section>
        </fieldset>
        <div className="settings-save">
          <span role="status">
            {error ||
              (editor
                ? "Confirm the name with the tick or press Enter."
                : saved
                  ? "Settings saved"
                  : dirty
                    ? "Unsaved changes"
                    : "")}
          </span>
          {dirty && (
            <button disabled={pending} onClick={() => change(initial)}>
              Discard
            </button>
          )}
          <button className="btn primary" disabled={pending || !dirty || !!editor} onClick={save}>
            {pending ? "Saving…" : "Save Changes"}
          </button>
        </div>
      </main>
    </div>
  );
}
