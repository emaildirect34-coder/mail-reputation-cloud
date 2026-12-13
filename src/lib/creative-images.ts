const escapeAttr = (value: string) => value.replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]!));

/** Preserve authored alt (including deliberately decorative alt=""). Never invent visual claims. */
export function completeImageAlt(html: string, offerName: string) {
  return html.replace(/<img\b[^>]*>/gi, tag => {
    if (/\balt\s*=/i.test(tag)) return tag;
    const decorative = /\b(?:width|height)\s*=\s*["']?1(?:["'\s>]|$)/i.test(tag) || /\brole\s*=\s*["']presentation["']/i.test(tag);
    const title = tag.match(/\btitle\s*=\s*(["'])(.*?)\1/i)?.[2];
    const label = decorative ? '' : title?.replace(/&(?:quot|apos|amp|lt|gt);/g, ' ').trim() || offerName.trim().slice(0, 160);
    return tag.replace(/\s*\/?>$/, end => ` alt="${escapeAttr(label)}"${end}`);
  });
}

export function creativeImagePaths(html: string) {
  return [...new Set([...html.matchAll(/\/api\/public\/creative\/[a-f0-9-]{36}\/[a-f0-9-]{36}\.(?:jpg|png|gif|webp)/gi)].map(match => match[0]))];
}

/** Preview uses this application's route, while persisted/sent HTML keeps absolute HTTPS URLs. */
export function previewCreativeImages(html: string) {
  return html.replace(/(<img\b[^>]*?\bsrc\s*=\s*)(["'])https:\/\/mail-reputation-cloud\.lovable\.app(\/api\/public\/creative\/[a-f0-9-]{36}\/[a-f0-9-]{36}\.(?:jpg|png|gif|webp))\2/gi,
    (_, prefix: string, quote: string, path: string) => `${prefix}${quote}${path}${quote}`);
}

/** Only our fixed marketing image route is rebranded, never external recipient or provider URLs. */
export function brandCreativeImages(html: string, origin: string, paths: string[]) {
  const allowed = new Set(paths);
  return html.replace(/(<img\b[^>]*?\bsrc\s*=\s*)(["'])(.*?)\2/gi, (all, prefix: string, quote: string, src: string) => {
    let path = src;
    try { path = new URL(src, origin).pathname; } catch { return all; }
    return allowed.has(path) ? `${prefix}${quote}${origin}${path}${quote}` : all;
  });
}