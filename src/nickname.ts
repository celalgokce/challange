const NICK_RE = /^[A-Za-zÇĞİÖŞÜçğıöşü0-9 _-]{2,24}$/;
const HAS_ALNUM = /[A-Za-zÇĞİÖŞÜçğıöşü0-9]/;

/** NFKC + boşluk sadeleştirme; tekillik anahtarı Türkçe küçük harfe çevrilmiş hâlidir. */
export function cleanNickname(raw: string): { display: string; key: string } | null {
  const display = raw.normalize("NFKC").replace(/\s+/g, " ").trim();
  if (!NICK_RE.test(display) || !HAS_ALNUM.test(display)) return null;
  return { display, key: display.toLocaleLowerCase("tr-TR") };
}
