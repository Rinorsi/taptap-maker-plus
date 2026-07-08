const RESPONSES_SUFFIX = "/responses";
const CHAT_COMPLETIONS_SUFFIX = "/chat/completions";
const MODELS_SUFFIX = "/models";

export function normalizeOpenAiCompatibleBaseUrl(baseUrl: string) {
  let value = baseUrl.trim().replace(/\/+$/, "");
  if (value.endsWith(CHAT_COMPLETIONS_SUFFIX)) value = value.slice(0, -CHAT_COMPLETIONS_SUFFIX.length);
  if (value.endsWith(RESPONSES_SUFFIX)) value = value.slice(0, -RESPONSES_SUFFIX.length);
  if (value.endsWith(MODELS_SUFFIX)) value = value.slice(0, -MODELS_SUFFIX.length);
  if (!value) return value;
  if (!/\/v\d+(?:$|\/)/i.test(value)) value = `${value}/v1`;
  return value;
}
