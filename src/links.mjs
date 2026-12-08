export function telegramText(text) {
  let out = '', pos = 0; const entities = [];
  for (const match of text.matchAll(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g)) {
    let url;
    try { url = new URL(match[2]); } catch { continue; }
    const host = url.hostname;
    const local = host === 'localhost' || host.endsWith('.local') || !host.includes('.') || /^10\./.test(host) || /^192\.168\./.test(host) || /^172\.(1[6-9]|2\d|3[01])\./.test(host);
    if (!local) continue;
    if (!host.includes('.') && host !== 'localhost') url.hostname += '.local';
    out += text.slice(pos, match.index);
    entities.push({ type: 'text_link', offset: out.length, length: match[1].length, url: url.href });
    out += match[1]; pos = match.index + match[0].length;
  }
  out += text.slice(pos);
  return { text: out, entities };
}
