function sha256Fallback(ascii: string): string {
  const rr = (v: number, a: number): number => (v >>> a) | (v << (32 - a));
  const maxW = Math.pow(2, 32);
  let res = '';
  const words: number[] = [];
  const bitLen = ascii.length * 8;
  const h: number[] = [];
  const k: number[] = [];
  let pc = 0;
  const comp: Record<number, boolean> = {};
  for (let c = 2; pc < 64; c++) {
    if (!comp[c]) {
      for (let i = 0; i < 313; i += c) comp[i] = true;
      h[pc] = (Math.pow(c, 0.5) * maxW) | 0;
      k[pc++] = (Math.pow(c, 1 / 3) * maxW) | 0;
    }
  }
  let pad = ascii + '\x80';
  while ((pad.length % 64) - 56) pad += '\x00';
  for (let i = 0; i < pad.length; i++) words[i >> 2] |= pad.charCodeAt(i) << (((3 - i) % 4) * 8);
  words[words.length] = (bitLen / maxW) | 0;
  words[words.length] = bitLen;
  for (let j = 0; j < words.length; ) {
    const w = words.slice(j, (j += 16));
    const oh = h.slice(0);
    for (let i = 0; i < 64; i++) {
      const w15 = w[i - 15], w2 = w[i - 2], a = h[0], e = h[4];
      const t1 = h[7] + (rr(e, 6) ^ rr(e, 11) ^ rr(e, 25)) + ((e & h[5]) ^ (~e & h[6])) + k[i] +
        (w[i] = i < 16 ? w[i] : (w[i - 16] + (rr(w15, 7) ^ rr(w15, 18) ^ (w15 >>> 3)) + w[i - 7] + (rr(w2, 17) ^ rr(w2, 19) ^ (w2 >>> 10))) | 0);
      const t2 = (rr(a, 2) ^ rr(a, 13) ^ rr(a, 22)) + ((a & h[1]) ^ (a & h[2]) ^ (h[1] & h[2]));
      h[7] = h[6]; h[6] = h[5]; h[5] = h[4]; h[4] = (h[3] + t1) | 0;
      h[3] = h[2]; h[2] = h[1]; h[1] = h[0]; h[0] = (t1 + t2) | 0;
    }
    for (let i = 0; i < 8; i++) h[i] = (h[i] + oh[i]) | 0;
  }
  for (let i = 0; i < 8; i++) {
    for (let j = 3; j + 1; j--) {
      const b = (h[i] >> (j * 8)) & 255;
      res += (b < 16 ? '0' : '') + b.toString(16);
    }
  }
  return res;
}

async function sha256(text: string): Promise<string> {
  if (typeof window !== 'undefined' && window.crypto?.subtle) {
    try {
      const d = await window.crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
      return Array.from(new Uint8Array(d)).map((b) => b.toString(16).padStart(2, '0')).join('');
    } catch { return sha256Fallback(text); }
  }
  return sha256Fallback(text);
}

export async function createSaltedHash(password: string): Promise<string> {
  const salt = Math.random().toString(16).slice(2, 10) + Date.now().toString(16).slice(-6);
  return `${salt}:${await sha256(`${salt}:${password}`)}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const parts = stored.split(':');
  return parts.length === 2 && (await sha256(`${parts[0]}:${password}`)) === parts[1];
}
