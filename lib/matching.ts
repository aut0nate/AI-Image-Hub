const styles: Record<string, RegExp> = {
  Surrealism: /\b(surreal(?:ism)?|dreamlike|impossible|faceless)\b/i,
  "Street Photography": /\b(street photography|city street|streets of)\b/i,
  "Portrait Photography": /\b(photographic portrait|photorealistic portrait|close-up portrait)\b/i,
  Fantasy: /\b(fantasy|magical|dragons?|enchanted)\b/i,
  "Sci-Fi": /\b(sci-fi|science fiction|spacesuits?|aliens?|astronauts?)\b/i,
  Cyberpunk: /\b(cyberpunk|holographic)\b/i,
  Cinematic: /\b(cinematic|neo-noir)\b/i,
  Painting: /\b(painting|oil on canvas|watercolour|impressionist)\b/i,
  Sketch: /\b(sketch|pencil|graphite)\b/i,
  Illustration: /\b(illustration|illustrated)\b/i,
  "Animal Portrait": /\bportrait of (?:a |an )?(cat|dog|tabby)\b/i,
  Schematic: /\b(blueprint|schematic)\b/i,
};
const subjects =
  "fog snow neon city night street portrait rain umbrella star robot cat dog space temple blue orange red fantasy abstract surreal samurai forest sunset landscape ocean mountain dragon flower futuristic architecture monochrome anime"
    .split(" ")
    .concat(["film grain", "black and white", "long exposure", "soft light", "negative space"]);
export function tagSlug(value: string) {
  return value.trim().replace(/\s+/g, "-");
}

export function normaliseTags(items: string[]) {
  return labels(items.map(tagSlug));
}

export function labels(items: string[]) {
  const seen = new Set<string>();
  return items
    .map((t) => t.trim().replace(/\s+/g, " "))
    .filter((t) => {
      const key = t.toLowerCase();
      if (!key || seen.has(key)) return false;
      seen.add(key);
      return true;
    });
}

export function promptMetadata(prompt: string) {
  // Only trust explicitly labelled fields. The importing app does not identify the image model.
  const model = prompt.match(/^Model:[ \t]*([^\r\n]{1,200})\r?$/im)?.[1];
  const provider = prompt.match(/^Provider:[ \t]*([^\r\n]{1,200})\r?$/im)?.[1];
  return metadata(provider, model);
}

export function matchPrompt(prompt: string) {
  return {
    ...promptMetadata(prompt),
    categories: Object.keys(styles).filter((name) => styles[name].test(prompt)),
    tags: normaliseTags(subjects.filter((word) => new RegExp("\\b" + word + "s?\\b", "i").test(prompt))),
  };
}

export function metadata(provider = "", model = "") {
  let name = provider.trim();
  if (/^open[\s-]?ai$/i.test(name)) name = "OpenAI";
  const value = model.trim();
  if (!name && /^(gpt[- ]image|dall[- ]?e)\b/i.test(value)) name = "OpenAI";
  if (!name && /^(imagen|nano banana|gemini)\b/i.test(value)) name = "Google";
  return { provider: name, model: value };
}
