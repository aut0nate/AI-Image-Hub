export type GalleryImage = {
  id: string;
  title: string;
  prompt: string;
  provider: string;
  model: string;
  category: string;
  categories: string[];
  tags: string[];
  imagePath: string;
  width: number;
  height: number;
  createdAt: string;
  updatedAt: string;
};

export type StudioImage = GalleryImage & {
  status: "Published" | "Draft" | "Needs review";
  originalPrompt: string;
};
export type ImageInput = Omit<StudioImage, "id" | "updatedAt" | "category" | "originalPrompt">;
export type Details = Omit<ImageInput, "imagePath" | "width" | "height">;
