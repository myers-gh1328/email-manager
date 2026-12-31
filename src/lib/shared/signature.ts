export function applySignature(text: string, signature: string) {
  const trimmedSignature = signature.trim();
  if (!trimmedSignature) return text;
  return `${text.trimEnd()}\n\n${trimmedSignature}`;
}
