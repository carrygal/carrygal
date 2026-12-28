export function mediaUrl(id: string | null | undefined, variant: "full" | "sm" = "full") {
  if (!id) return null;
  return variant === "sm" ? `/api/media/${id}?v=sm` : `/api/media/${id}`;
}
