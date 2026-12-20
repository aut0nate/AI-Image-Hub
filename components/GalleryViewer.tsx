import { ArrowLeft, ChevronLeft, ChevronRight, Copy, Download, Link2, Maximize2, Minimize2 } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useLayoutEffect, useRef, useState } from "react";
import type { GalleryImage } from "@/lib/types";
import { formatDate } from "@/lib/format";

type Props = {
  image: GalleryImage;
  images: GalleryImage[];
  isAdmin: boolean;
  close: () => void;
  onTag: (tag: string) => void;
  onChange: (image: GalleryImage, index: number) => void;
};

export function GalleryViewer({ image, images, isAdmin, close, onChange, onTag }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const index = images.indexOf(image);
  const [expanded, setExpanded] = useState(false);
  useLayoutEffect(() => {
    const node = dialog.current!;
    node.showModal();
    return () => node.close();
  }, []);
  useLayoutEffect(() => {
    if (dialog.current) dialog.current.scrollTop = 0;
  }, [image.id]);

  function move(delta: number) {
    const next = (index + delta + images.length) % images.length;
    onChange(images[next], next);
  }

  return (
    <dialog
      aria-labelledby="viewer-title"
      ref={dialog}
      onCancel={(event) => {
        event.preventDefault();
        if (expanded) setExpanded(false);
        else close();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) close();
      }}
      onKeyDown={(event) => {
        if (event.key === "ArrowRight") move(1);
        if (event.key === "ArrowLeft") move(-1);
      }}
    >
      <div className="detail">
        <div className="line">
          <button onClick={close}>
            <ArrowLeft size={17} />
            Gallery
          </button>
          <span className="pos" aria-live="polite">
            {index + 1} / {images.length}
          </span>
          {images.length > 1 && (
            <>
              <button className="prev" aria-label="Previous Image" onClick={() => move(-1)}>
                <ChevronLeft size={18} />
              </button>
              <button className="next" aria-label="Next Image" onClick={() => move(1)}>
                <ChevronRight size={18} />
              </button>
            </>
          )}
        </div>
        <div className={expanded ? "large expanded" : "large"}>
          <button
            className="frame"
            aria-label={expanded ? "Show Prompt" : "Expand Image"}
            aria-expanded={expanded}
            onClick={() => setExpanded(!expanded)}
          >
            <Image
              key={image.id}
              alt={image.prompt.trim().slice(0, 150)}
              src={image.imagePath}
              width={image.width}
              height={image.height}
              loading="eager"
              quality={86}
              sizes={expanded ? "100vw" : "(max-width:760px) 100vw, 55vw"}
            />
            <span>{expanded ? <Minimize2 size={18} /> : <Maximize2 size={18} />}</span>
          </button>
          <aside key={image.id} hidden={expanded}>
            <span className="tag">
              {image.provider} · {image.model}
            </span>
            <p className="styles">{image.categories.join(" · ")}</p>
            <h2 id="viewer-title">Prompt</h2>
            <Prompt text={image.prompt} />
            {image.tags.length > 0 && (
              <div className="prompt-tags" role="group" aria-label="Filter by Tag">
                {image.tags.map((tag) => (
                  <button key={tag} onClick={() => onTag(tag)}>#{tag}</button>
                ))}
              </div>
            )}
            <Actions image={image} isAdmin={isAdmin} />
          </aside>
        </div>
      </div>
    </dialog>
  );
}

function Prompt({ text }: { text: string }) {
  const ref = useRef<HTMLParagraphElement>(null);
  const [showAll, setShowAll] = useState(false);
  const [long, setLong] = useState(false);
  useLayoutEffect(() => {
    const node = ref.current!;
    const observer = new ResizeObserver(() => {
      if (!showAll) setLong(node.scrollHeight > node.clientHeight + 1);
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, [showAll]);
  return (
    <>
      <p ref={ref} id="prompt-text" className={showAll ? "original" : "original short"}>
        {text}
      </p>
      {long && (
        <button
          className="read"
          aria-expanded={showAll}
          aria-controls="prompt-text"
          onClick={() => setShowAll(!showAll)}
        >
          {showAll ? "Show Less" : "Full Prompt"}
        </button>
      )}
    </>
  );
}

function Actions({ image, isAdmin }: Pick<Props, "image" | "isAdmin">) {
  const [message, setMessage] = useState("");
  const [manual, setManual] = useState("");
  async function copy(kind: "Prompt" | "Link") {
    const value = kind === "Prompt" ? image.prompt : window.location.href;
    setManual("");
    try {
      await navigator.clipboard.writeText(value);
      setMessage(kind + " copied");
    } catch {
      setManual(value);
      setMessage("Select the text below to copy it manually.");
    }
  }
  return (
    <>
      <div className="actions">
        <button className="copy" onClick={() => copy("Prompt")}>
          <Copy size={16} />
          Copy Prompt
        </button>
        <button onClick={() => copy("Link")}>
          <Link2 size={16} />
          Copy Link
        </button>
        <a download href={image.imagePath + "?download=1"}>
          <Download size={16} />
          Download
        </a>
        {isAdmin && <Link href={"/admin/images/" + image.id + "/edit"}>Edit Image</Link>}
      </div>
      <div className="message" role="status">
        {message}
      </div>
      {manual && (
        <textarea readOnly aria-label="Text to copy" value={manual} onFocus={(event) => event.target.select()} />
      )}
      <small>
        {formatDate(image.createdAt)} · {image.width} × {image.height}
      </small>
    </>
  );
}
