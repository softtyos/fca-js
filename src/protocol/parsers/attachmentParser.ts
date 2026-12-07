import type { Attachment } from "../../types/models";

function asRecord(val: unknown): Record<string, unknown> {
  return val && typeof val === "object" ? (val as Record<string, unknown>) : {};
}

function asString(val: unknown): string | undefined {
  return typeof val === "string" ? val : typeof val === "number" ? String(val) : undefined;
}

function asNumber(val: unknown): number | undefined {
  return typeof val === "number" ? val : undefined;
}

/**
 * Normalizes raw Facebook attachment objects (Mercury, GraphQL, or MQTT delta formats).
 */
export function parseAttachment(raw: unknown): Attachment {
  const item = asRecord(raw);
  const mercury = asRecord(item.mercury);
  const blob = asRecord(mercury.blob_attachment ?? item.blob_attachment ?? item);
  const sticker = asRecord(mercury.sticker_attachment ?? item.sticker_attachment);
  const extensible = asRecord(mercury.extensible_attachment ?? item.extensible_attachment);

  // 1. Sticker
  if (sticker.id || item.sticker_id || blob.__typename === "MessageSticker") {
    return {
      type: "sticker",
      ID: asString(sticker.id ?? item.sticker_id),
      stickerID: asString(sticker.id ?? item.sticker_id),
      packID: asString(asRecord(sticker.pack).id),
      url: asString(sticker.url),
      width: asNumber(sticker.width),
      height: asNumber(sticker.height),
      raw,
    };
  }

  // 2. Extensible attachment (share / location)
  if (extensible.story_attachment || item.story_attachment) {
    const story = asRecord(extensible.story_attachment ?? item.story_attachment);
    const media = asRecord(story.media);
    const image = asRecord(media.image);
    return {
      type: "share",
      ID: asString(extensible.legacy_attachment_id ?? item.id),
      title: asString(story.title_with_entities ? asRecord(story.title_with_entities).text : story.title),
      description: asString(story.description ? asRecord(story.description).text : undefined),
      url: asString(story.url),
      previewUrl: asString(image.uri),
      width: asNumber(image.width),
      height: asNumber(image.height),
      raw,
    };
  }

  const typename = asString(blob.__typename ?? item.attach_type ?? item.type) ?? "";
  const lowerType = typename.toLowerCase();

  // 3. Photo
  if (lowerType.includes("image") || lowerType === "photo") {
    const isAnimated = lowerType.includes("animated");
    const largePreview = asRecord(blob.large_preview ?? blob.preview ?? blob.animated_image);
    const originalDims = asRecord(blob.original_dimensions);
    return {
      type: isAnimated ? "animated_image" : "photo",
      ID: asString(blob.legacy_attachment_id ?? blob.id ?? item.fbid),
      url: asString(largePreview.uri ?? blob.url ?? item.url),
      previewUrl: asString(asRecord(blob.preview).uri ?? largePreview.uri),
      filename: asString(blob.filename ?? item.filename),
      mimeType: asString(blob.mimetype ?? item.mime_type),
      width: asNumber(originalDims.x ?? largePreview.width),
      height: asNumber(originalDims.y ?? largePreview.height),
      raw,
    };
  }

  // 4. Video
  if (lowerType.includes("video")) {
    const preview = asRecord(blob.large_image ?? blob.chat_image);
    return {
      type: "video",
      ID: asString(blob.legacy_attachment_id ?? blob.id ?? item.fbid),
      url: asString(blob.playable_url ?? blob.url ?? item.url),
      previewUrl: asString(preview.uri),
      filename: asString(blob.filename ?? item.filename),
      duration: asNumber(blob.playable_duration_in_ms),
      width: asNumber(blob.original_dimensions ? asRecord(blob.original_dimensions).x : preview.width),
      height: asNumber(blob.original_dimensions ? asRecord(blob.original_dimensions).y : preview.height),
      raw,
    };
  }

  // 5. Audio
  if (lowerType.includes("audio")) {
    return {
      type: "audio",
      ID: asString(blob.legacy_attachment_id ?? blob.id ?? item.fbid),
      url: asString(blob.playable_url ?? blob.url ?? item.url),
      filename: asString(blob.filename ?? item.filename),
      duration: asNumber(blob.playable_duration_in_ms),
      raw,
    };
  }

  // 6. Generic file
  if (lowerType.includes("file")) {
    return {
      type: "file",
      ID: asString(blob.legacy_attachment_id ?? blob.id ?? item.fbid),
      url: asString(blob.url ?? item.url),
      filename: asString(blob.filename ?? item.filename),
      mimeType: asString(blob.content_type ?? blob.mimetype ?? item.mime_type),
      raw,
    };
  }

  return {
    type: "unknown",
    ID: asString(blob.legacy_attachment_id ?? blob.id ?? item.id),
    url: asString(blob.url ?? item.url),
    filename: asString(blob.filename ?? item.filename),
    raw,
  };
}

export function parseAttachments(rawList: unknown): Attachment[] {
  if (!Array.isArray(rawList)) return [];
  return rawList.map(parseAttachment);
}
