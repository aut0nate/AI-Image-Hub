import { labels, metadata } from "./matching";

export type Generation = { provider: string; model: string };

export function sameName(a: string, b: string) {
  return a.trim().toLowerCase() === b.trim().toLowerCase();
}

// History is newest first. Never mix a detected provider with another provider's default.
export function generationOptions(
  history: Generation[],
  file: Generation,
  prompt: Generation,
  manual: Partial<Generation>,
) {
  const complete = history.filter(
    (h) => h.provider && h.model && !sameName(h.provider, "Unknown") && !sameName(h.model, "Unknown"),
  );
  const last = complete[0];
  const compatibleModel = !file.model || !prompt.model || sameName(file.model, prompt.model);
  const providerHint = file.provider || (compatibleModel ? prompt.provider : "");
  const compatiblePrompt = !file.provider || !prompt.provider || sameName(file.provider, prompt.provider);
  const modelHint = file.model || (compatiblePrompt ? prompt.model : "");
  const modelMatch = modelHint && complete.find((h) => sameName(h.model, modelHint));
  const suggestedProvider = providerHint || (modelMatch ? modelMatch.provider : "");
  const provider = manual.provider ?? (suggestedProvider || (modelHint ? "" : (last?.provider ?? "")));
  const matching = history.filter((h) => sameName(h.provider, provider));
  const detected =
    modelHint && (!suggestedProvider || sameName(provider, suggestedProvider)) ? modelHint : "";
  const remembered = complete.find((h) => sameName(h.provider, provider))?.model;
  const model = manual.model ?? (detected || remembered || "");
  return {
    provider,
    model,
    providers: labels([provider, ...history.map((h) => h.provider), "OpenAI", "Google"]),
    models: labels([model, ...(provider ? matching : history).map((h) => h.model)]),
    usingHistory: !!(
      (manual.provider === undefined && !providerHint && provider) ||
      (manual.model === undefined && !detected && remembered)
    ),
  };
}
