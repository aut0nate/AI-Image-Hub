import { GalleryShell } from "@/components/GalleryShell";
import { getAdminSession } from "@/lib/auth";
import { ranked, getImages } from "@/lib/db";

export default async function HomePage() {
  const images = getImages();
  const categories = ranked(images.flatMap((i) => i.categories));
  const models = ranked(images.map((i) => i.model));
  const isAdmin = Boolean(await getAdminSession());
  return <GalleryShell categories={categories} images={images} isAdmin={isAdmin} models={models} />;
}
