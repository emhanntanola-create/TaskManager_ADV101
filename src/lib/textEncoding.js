const cp1252Bytes = new Map([
  [0x20ac, 0x80], [0x201a, 0x82], [0x0192, 0x83], [0x201e, 0x84], [0x2026, 0x85],
  [0x2020, 0x86], [0x2021, 0x87], [0x02c6, 0x88], [0x2030, 0x89], [0x0160, 0x8a],
  [0x2039, 0x8b], [0x0152, 0x8c], [0x017d, 0x8e], [0x2018, 0x91], [0x2019, 0x92],
  [0x201c, 0x93], [0x201d, 0x94], [0x2022, 0x95], [0x2013, 0x96], [0x2014, 0x97],
  [0x02dc, 0x98], [0x2122, 0x99], [0x0161, 0x9a], [0x203a, 0x9b], [0x0153, 0x9c],
  [0x017e, 0x9e], [0x0178, 0x9f],
]);

const suspiciousEncoding = /[\u00f0\u00e2\u00c3\u00c2\u00ef\u0178\ufffd]/;
const mojibakeChunk = /[\u0080-\u00ff\u0152\u0153\u0178\u2018-\u2122]+/g;

export function repairMojibake(value) {
  if (typeof value !== "string" || !suspiciousEncoding.test(value)) return value;
  let result = value;
  for (let pass = 0; pass < 3 && suspiciousEncoding.test(result); pass += 1) {
    const next = result.replace(mojibakeChunk, (chunk) => {
      if (!suspiciousEncoding.test(chunk)) return chunk;
      const bytes = [];
      for (const character of chunk) {
        const point = character.codePointAt(0);
        if (point <= 0x7f || (point >= 0xa0 && point <= 0xff)) bytes.push(point);
        else if (point >= 0x80 && point <= 0x9f) bytes.push(point);
        else if (cp1252Bytes.has(point)) bytes.push(cp1252Bytes.get(point));
        else bytes.push(...new TextEncoder().encode(character));
      }
      return new TextDecoder("utf-8").decode(new Uint8Array(bytes));
    });
    if (next === result) break;
    result = next;
  }
  return result;
}

export function repairStoredText(value) {
  if (typeof value === "string") return repairMojibake(value);
  if (Array.isArray(value)) return value.map(repairStoredText);
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [repairMojibake(key), repairStoredText(item)]));
  }
  return value;
}
