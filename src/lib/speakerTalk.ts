export function getPublicTalkTitle(title?: string, role?: string) {
  const trimmed = title?.trim();
  if (!trimmed || /^(tbd|tba|to be (announced|determined)|keynote speech)[.!?]*$/i.test(trimmed)) return;
  if (role?.toLowerCase().startsWith(trimmed.toLowerCase())) return;
  return trimmed;
}
