"use client";

import { ArrowUpRight, ChevronDown, LoaderCircle, LogIn, Grid2X2, Grid3X3, Search, Shuffle, SlidersHorizontal } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { GalleryImage } from "@/lib/types";
import { tagSlug } from "@/lib/matching";
import { GalleryViewer } from "./GalleryViewer";
import "./gallery.css";

type GalleryShellProps = {
  images: GalleryImage[];
  categories: string[];
  isAdmin: boolean;
  models: string[];
};

function watchWidth(update: () => void) {
  window.addEventListener("resize", update);
  return () => window.removeEventListener("resize", update);
}

function viewportWidth() {
  return window.innerWidth;
}

function toggle(values: string[], value: string) {
  return values.includes(value) ? values.filter((v) => v !== value) : [...values, value];
}

function formatOf(image: GalleryImage) {
  return image.width === image.height ? "Square" : image.width > image.height ? "Landscape" : "Portrait";
}

function imageUrl(id: string | null) {
  const url = new URL(window.location.href);
  if (id) url.searchParams.set("image", id);
  else url.searchParams.delete("image");
  return url.href;
}

function FilterGroup({
  label,
  options,
  active,
  onChange
}: {
  label: string;
  options: string[];
  active: string[];
  onChange: (selection: string[]) => void;
}) {
  return (
    <fieldset>
      <legend>{label}</legend>
      {options.map((value) => (
        <button key={value} aria-pressed={active.includes(value)} onClick={() => onChange(toggle(active, value))}>
          {value}
        </button>
      ))}
    </fieldset>
  );
}

function shuffledIds(images: GalleryImage[], results: GalleryImage[]) {
  const keys = images.map((image) => image.id);
  for (let i = keys.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [keys[i], keys[j]] = [keys[j], keys[i]];
  }
  const matches = new Set(results.map((image) => image.id));
  const first = keys.findIndex((key) => matches.has(key));
  if (keys[first] === results[0]?.id) {
    const last = keys.findLastIndex((key) => matches.has(key));
    [keys[first], keys[last]] = [keys[last], keys[first]];
  }
  return keys;
}

const batch = 24;

export function GalleryShell({ images, categories, isAdmin, models }: GalleryShellProps) {
  const [activeCategories, setCategories] = useState<string[]>([]);
  const [activeModels, setModels] = useState<string[]>([]);
  const [formats, setFormats] = useState<string[]>([]);
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [compact, setCompact] = useState(false);
  const [order, setOrder] = useState<string[]>([]);
  const [limit, setLimit] = useState(batch);
  const filterButton = useRef<HTMLButtonElement>(null);
  const [expanded, setExpanded] = useState(false);
  const loader = useRef<HTMLDivElement>(null);
  const width = useSyncExternalStore(watchWidth, viewportWidth, () => 1280);
  const base = width < 600 ? 2 : width < 960 ? 3 : 4;
  const count = base + Number(compact);
  const params = useSearchParams();
  const id = params.get("image");
  const tag = tagSlug(params.get("tag") ?? "");
  const selected = images.find((image) => image.id === id);
  const activeCount = activeCategories.length + activeModels.length + formats.length;
  const terms = query.toLowerCase().trim().split(/\s+/);
  const results = images.filter((image) => {
    const text = [image.prompt, ...image.categories, ...image.tags, image.model, image.provider].join(" ").toLowerCase();
    return (
      (!tag || image.tags.some((value) => value.toLowerCase() === tag.toLowerCase())) &&
      (!activeCategories.length || image.categories.some((c) => activeCategories.includes(c))) &&
      (!activeModels.length || activeModels.includes(image.model)) &&
      (!formats.length || formats.includes(formatOf(image))) &&
      terms.every((term) => text.includes(term))
    );
  });
  if (order.length) {
    const ranks = new Map(order.map((key, i) => [key, i]));
    results.sort((a, b) => (ranks.get(a.id) ?? 0) - (ranks.get(b.id) ?? 0));
  }
  // The gallery ranks styles in descending order of image count.
  const slots = width < 365 ? 1
    : width < 400 ? 2
    : width < 490 ? 3
    : width < 800 ? 4
    : width < 1050 ? 5
    : width < 1260 ? 7
    : 8;
  const quick = expanded ? categories : categories.slice(0, slots);
  const hasMore = limit < results.length;
  useEffect(() => {
    const target = loader.current;
    if (!target || !hasMore) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) {
        observer.disconnect();
        setLimit(limit + batch);
      }
    }, { rootMargin: "0px 0px 240px" });
    observer.observe(target);
    return () => observer.disconnect();
  }, [hasMore, limit]);

  const columns = Array.from({ length: count }, () => ({ height: 0, items: [] as GalleryImage[] }));
  // Estimate the height in column widths from the stored image dimensions.
  for (const image of results.slice(0, limit)) {
    const shortest = columns.reduce((a, b) => (a.height <= b.height ? a : b));
    shortest.items.push(image);
    shortest.height += image.height / image.width + 0.05;
  }

  function restartResults() {
    setLimit(batch);
    window.scrollTo({ top: 0, behavior: "instant" });
  }
  function reset() {
    if (tag) window.history.replaceState(null, "", "/");
    setCategories([]);
    setModels([]);
    setFormats([]);
    setQuery("");
    restartResults();
  }
  function resetGallery() {
    reset();
    setOrder([]);
    setExpanded(false);
    setOpen(false);
  }
  function closeFilters() {
    setOpen(false);
    filterButton.current?.focus();
  }
  function closeImage() {
    if (window.history.state?.fromGallery) window.history.back();
    else window.history.replaceState(null, "", imageUrl(null));
  }
  return (
    <main
      className="hub"
      onKeyDown={(e) => {
        if (e.key === "Escape" && open && !selected) closeFilters();
      }}
    >
      <div className="gallery-bar">
        <header>
          <h1>
            <button
              type="button"
              onClick={resetGallery}
              aria-label="AI Image Hub – Reset Gallery and Show Newest Images First"
            >
              <Image alt="" src="/brand/ai-art-hub-logo.png" width={46} height={46} priority />
            </button>
          </h1>
          <label className="search">
            <Search size={18} aria-hidden />
            <input
              type="search"
              aria-label="Search images and prompts"
              placeholder={width < 900 ? "Search gallery" : "Search images and prompts"}
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                restartResults();
              }}
            />
          </label>
          <button
            className="shuffle" aria-label="Shuffle"
            disabled={results.length < 2}
            onClick={() => {
              setOrder(shuffledIds(images, results));
              restartResults();
            }}
          >
            <Shuffle size={16} />
            <span>Shuffle</span>
          </button>
          {!isAdmin && (
            <Link className="login" href="/login">
              <LogIn size={16} aria-hidden /> Sign In
            </Link>
          )}
        </header>
        {isAdmin && (
          <div className="owner">
            <Link href="/admin">Manage</Link>
            <Link href="/admin/new">Upload</Link>
          </div>
        )}
        <nav aria-label="Browse the gallery">
          <div className="topics" id="gallery-styles">
            <button aria-pressed={!tag && !activeCategories.length} onClick={tag ? resetGallery : () => { setCategories([]); restartResults(); }}>
              All
            </button>
            {quick.map((value) => (
              <button
                key={value}
                aria-pressed={activeCategories.includes(value)}
                onClick={() => {
                  setCategories(activeCategories.length === 1 && activeCategories[0] === value ? [] : [value]);
                  restartResults();
                }}
              >
                {value}
              </button>
            ))}
            {categories.length > slots && (
              <button
                className="styles-toggle"
                aria-expanded={expanded}
                aria-controls="gallery-styles"
                onClick={() => setExpanded(!expanded)}
              >
                <span>{expanded ? "Fewer" : "More"}<span className="styles-label"> Styles</span></span>
                <ChevronDown size={15} aria-hidden />
              </button>
            )}
          </div>
          <div className="tools">
            <button
              className="filter"
              ref={filterButton}
              aria-label={activeCount ? "Filters, " + activeCount + " selected" : "Filters"}
              aria-controls="gallery-filters"
              aria-expanded={open}
              onClick={() => setOpen(!open)}
            >
              <SlidersHorizontal size={17} />
              <span>Filters</span>
              {activeCount > 0 && <b>{activeCount}</b>}
            </button>
            <button
              className="density"
              aria-label="Compact Grid"
              aria-pressed={compact}
              onClick={() => setCompact(!compact)}
            >
              {compact ? <Grid2X2 size={17} /> : <Grid3X3 size={17} />}
            </button>
          </div>
        </nav>
        {tag && (
          <div className="active-tag">
            <strong>#{tag}</strong>
            <span>{results.length} {results.length === 1 ? "image" : "images"}</span>
            <button onClick={resetGallery}>Clear Tags</button>
          </div>
        )}
        <div id="gallery-filters" className="options" hidden={!open}>
          <FilterGroup label="Style" options={categories} active={activeCategories} onChange={setCategories} />
          <FilterGroup label="Model" options={models} active={activeModels} onChange={setModels} />
          <FilterGroup
            label="Format"
            options={["Portrait", "Landscape", "Square"]}
            active={formats}
            onChange={setFormats}
          />
          <div className="apply">
            <button onClick={tag ? resetGallery : reset}>Clear All</button>
            <button className="done" onClick={() => { closeFilters(); restartResults(); }}>
              Show {results.length} {results.length === 1 ? "Image" : "Images"}
            </button>
          </div>
        </div>
      </div>
      <span className="sr" role="status">
        {results.length} {results.length === 1 ? "image" : "images"}
      </span>
      <section className="art" aria-label="Gallery images">
        {columns.map((column, index) => (
          <div className="column" key={index}>
            {column.items.map((image, i) => (
              <button
                className="tile"
                key={image.id}
                aria-label={"View Prompt for " + image.prompt.trim().slice(0, 100)}
                onClick={() => window.history.pushState({ fromGallery: true }, "", imageUrl(image.id))}
              >
                <Image
                  alt={image.prompt.trim().slice(0, 100)}
                  src={image.imagePath}
                  width={image.width}
                  height={image.height}
                  quality={78}
                  loading={i === 0 ? "eager" : "lazy"}
                  sizes={
                    compact
                      ? "(max-width:599px) 33vw, (max-width:959px) 25vw, 20vw"
                      : "(max-width:599px) 50vw, (max-width:959px) 33vw, 25vw"
                  }
                />
                <span className="hint">
                  View Prompt
                  <ArrowUpRight size={16} />
                </span>
              </button>
            ))}
          </div>
        ))}
      </section>
      {!results.length && (
        <div className="empty">
          <p>{images.length ? "No images match your search or filters." : "No images yet."}</p>
          {images.length > 0 && (
            <button className="reset" onClick={tag ? resetGallery : reset}>
              Clear Search and Filters
            </button>
          )}
        </div>
      )}
      {hasMore && (
        <div className="loader" role="status" ref={loader}>
          <LoaderCircle size={24} aria-hidden />
          <span className="sr">Loading more images</span>
        </div>
      )}
      {!hasMore && (
        <footer>
          {order.length > 0 && (
            <button onClick={() => { setOrder([]); restartResults(); }}>Newest First</button>
          )}
          <span>© {new Date().getFullYear()} <a href="https://nathandarker.it">Nathan Darker</a></span>
        </footer>
      )}
      {selected && (
        <GalleryViewer
          image={selected}
          images={results.includes(selected) ? results : images}
          isAdmin={isAdmin}
          close={closeImage}
          onTag={(value) => {
            resetGallery();
            window.history.replaceState(null, "", "/?" + new URLSearchParams({ tag: value }));
          }}
          onChange={(next, index) => {
            if (index >= limit) setLimit(index + 1);
            window.history.replaceState({ fromGallery: window.history.state?.fromGallery }, "", imageUrl(next.id));
          }}
        />
      )}
    </main>
  );
}
