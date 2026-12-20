"use client";
import {
  ArrowUpRight,
  ArrowDownWideNarrow,
  LayoutGrid,
  List,
  LogOut,
  Plus,
  Search,
  SlidersHorizontal,
  Settings,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useEffect } from "react";
import { logoutAction } from "@/lib/actions";
import { labels, metadata } from "@/lib/matching";
import type { Generation } from "@/lib/generation-options";
import type { StudioImage } from "@/lib/types";
import { ImageForm } from "./ImageForm";
import "./studio.css";

const tabs = ["All Images", "Published", "Draft", "Needs review"];
export function AdminShell({
  images,
  history,
  initial,
  local,
  autoTagDefault,
}: {
  images: StudioImage[];
  history: Generation[];
  initial?: string;
  local: boolean;
  autoTagDefault: boolean;
}) {
  const router = useRouter();
  const [auto, setAuto] = useState(autoTagDefault);
  const [editing, setEditing] = useState<StudioImage | "new" | undefined>(
    initial === "new" ? "new" : images.find((i) => i.id === initial),
  );
  const [tab, setTab] = useState(tabs[0]);
  const [query, setQuery] = useState("");
  const [list, setList] = useState(false);
  const [reverse, setReverse] = useState(false);
  const [open, setOpen] = useState(false);
  const [filters, setFilters] = useState<Record<string, string[]>>({});
  const [notice, setNotice] = useState("");
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(""), 3500);
    return () => clearTimeout(timer);
  }, [notice]);
  function reset() {
    setTab(tabs[0]);
    setQuery("");
    setFilters({});
    setOpen(false);
    setReverse(false);
  }
  function close(message?: string) {
    setEditing(undefined);
    if (initial) router.replace("/admin", { scroll: false });
    if (message) {
      setNotice(message);
      router.refresh();
    }
  }
  const terms = query.toLowerCase().trim().split(/\s+/);
  const groups: Record<string, (i: StudioImage) => string[]> = {
    Provider: (i) => [metadata(i.provider).provider],
    Model: (i) => [i.model],
    Categories: (i) => i.categories,
    Tags: (i) => i.tags,
  };
  const matches = images.filter((i) => {
    if (tab !== tabs[0] && i.status !== tab) return false;
    const text = [
      i.title,
      i.prompt,
      i.originalPrompt,
      i.provider,
      metadata(i.provider).provider,
      i.model,
      ...i.categories,
      ...i.tags,
    ]
      .join(" ")
      .toLowerCase();
    return (
      terms.every((t) => text.includes(t)) &&
      Object.entries(filters).every(
        ([key, chosen]) =>
          !chosen.length ||
          chosen.some((v) => groups[key](i).some((label) => label.toLowerCase() === v.toLowerCase())),
      )
    );
  });
  if (reverse) matches.reverse();
  const count = Object.values(filters).flat().length;
  return (
    <div className="studio">
      <div className="mast">
        <header>
          <button className="brand" onClick={reset} title="Reset Library">
            <img src="/brand/ai-art-hub-logo.png" alt="" />
            Studio{local && <span className="preview">Local</span>}
          </button>
          <div className="row">
            <Link href="/" aria-label="View Gallery" className="gallery-link">
              <span className="wide">View Gallery</span>
              <ArrowUpRight />
            </Link>
            <Link href="/admin/settings" aria-label="Settings" title="Settings" className="round">
              <Settings size={18} />
            </Link>
            <form action={logoutAction}>
              <button title="Log Out" aria-label="Log Out" className="round">
                <LogOut />
              </button>
            </form>
          </div>
        </header>
      </div>
      <main className="wrap">
        <div className="bar heading">
          <h1>
            Image Library <span className="count">{images.length + " images"}</span>
          </h1>
          <div className="row">
            <button className="btn primary" onClick={() => setEditing("new")}>
              <Plus />
              Upload<span className="wide">Image</span>
            </button>
          </div>
        </div>
        <div className="tabs">
          {tabs.map((t) => (
            <button
              key={t}
              className={tab === t ? "on" : ""}
              aria-pressed={tab === t}
              onClick={() => setTab(t)}
            >
              {t === "Draft" ? "Drafts" : t === "Needs review" ? "Needs Review" : t}
              {t !== tabs[0] && <b>{images.filter((i) => i.status === t).length}</b>}
            </button>
          ))}
        </div>
        <div className="row tools">
          <label className="search">
            <Search />
            <input
              type="search"
              aria-label="Search library"
              placeholder="Search library"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </label>
          <button className="btn" aria-label="Filters" aria-expanded={open} onClick={() => setOpen(!open)}>
            <SlidersHorizontal />
            <span className="wide">Filters</span>
            {count > 0 && <b>{count}</b>}
          </button>
          <button
            className="btn"
            aria-label={reverse ? "Show Newest First" : "Show Oldest First"}
            onClick={() => setReverse(!reverse)}
          >
            <ArrowDownWideNarrow style={{ transform: reverse ? "scaleY(-1)" : undefined }} />
            <span className="wide">{reverse ? "Oldest" : "Newest"} First</span>
          </button>
          <div className="mode">
            {[LayoutGrid, List].map((Icon, i) => (
              <button
                key={i}
                aria-label={i ? "List View" : "Grid View"}
                className={!!i === list ? "on" : ""}
                onClick={() => setList(!!i)}
              >
                <Icon />
              </button>
            ))}
          </div>
        </div>
        {open && (
          <div className="filters">
            {Object.entries(groups).map(([key, get]) => (
              <label key={key}>
                <select
                  className="field"
                  aria-label={key}
                  value=""
                  onChange={(e) => {
                    const value = e.target.value;
                    if (value) setFilters({ ...filters, [key]: labels([...(filters[key] || []), value]) });
                  }}
                >
                  <option value="">{key}</option>
                  {labels(images.flatMap(get))
                    .sort()
                    .map((v) => (
                      <option key={v}>{v}</option>
                    ))}
                </select>
              </label>
            ))}
            <button
              onClick={() => {
                setFilters({});
                setQuery("");
              }}
            >
              Clear Filters
            </button>
            {Object.entries(filters).flatMap(([key, values]) =>
              values.map((v) => (
                <button
                  key={key + v}
                  className="chip"
                  onClick={() => setFilters({ ...filters, [key]: values.filter((t) => t !== v) })}
                >
                  {v} ×
                </button>
              )),
            )}
          </div>
        )}
        <section className={"grid" + (list ? " list" : "")} aria-label="Images">
          {matches.map((i) => {
            const state = (
              <>
                <i
                  className={
                    "dot " + (i.status === "Draft" ? "draft" : i.status === "Needs review" ? "review" : "")
                  }
                />
                {i.status === "Needs review" ? "Needs Review" : i.status}
              </>
            );
            return (
              <button className="card" key={i.id} onClick={() => setEditing(i)}>
                <div className="art">
                  <img alt="" loading="lazy" src={i.imagePath} />
                  <span className="pill">{state}</span>
                </div>
                <div className="caption">
                  <div className="bar">
                    <span className="title">{i.title}</span>
                    {!list && (
                      <span className="muted">
                        <ArrowUpRight />
                      </span>
                    )}
                  </div>
                  <span className="meta">
                    {i.categories[0] || "Uncategorised"}
                    {i.categories.length > 1 ? " +" + (i.categories.length - 1) : ""} ·{" "}
                    {i.model || "Model missing"}
                  </span>
                </div>
                {list && <span className="flag row">{state}</span>}
              </button>
            );
          })}
          {!matches.length && <div className="empty">No matching images. </div>}
        </section>
        <footer>
          © {new Date().getFullYear()} <a href="https://nathandarker.it">Nathan Darker</a>
        </footer>
      </main>
      {editing && (
        <ImageForm
          auto={auto}
          setAuto={setAuto}
          image={editing === "new" ? undefined : editing}
          images={images}
          history={history}
          close={close}
        />
      )}
      {notice && (
        <div role="status" className="toast">
          {notice}
        </div>
      )}
    </div>
  );
}
