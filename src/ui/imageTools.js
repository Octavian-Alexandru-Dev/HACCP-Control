// Preparazione delle immagini salvate direttamente in Firestore (firma del
// personale, logo del locale): tutto nel browser, con un canvas.
//
// - Formato PNG: senza perdita di qualità, e con la trasparenza che serve
//   alla firma per stare sopra le righe del report.
// - Misure fisse e piccole: un documento Firestore ha un limite di 1 MiB e
//   viene letto spesso (la firma sta nel profilo, il logo in ogni pagina),
//   quindi l'immagine si ritaglia e si riduce prima di salvarla.
//
// Firma: si tolgono i margini bianchi, lo sfondo chiaro diventa
// trasparente (anche da una foto su carta), e il tratto si centra in un
// riquadro allungato 600×200 (3:1, la forma di una firma). Logo: si
// riduce dentro 600×240 mantenendo le proporzioni, senza toccare i colori.

export const SIGNATURE_SIZE = { width: 600, height: 200 };
export const LOGO_MAX = { width: 600, height: 240 };
export const MAX_DATA_URL = 400 * 1024; // ben sotto il limite di Firestore
const MAX_INPUT_SIDE = 2400;

export function loadImage(file) {
  return new Promise((resolve, reject) => {
    if (!file?.type?.startsWith("image/")) { reject(new Error("Il file scelto non è un'immagine.")); return; }
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("Immagine non leggibile.")); };
    img.src = url;
  });
}

function toCanvas(source) {
  const w = source.naturalWidth || source.width;
  const h = source.naturalHeight || source.height;
  const scale = Math.min(1, MAX_INPUT_SIDE / Math.max(w, h));
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(w * scale));
  c.height = Math.max(1, Math.round(h * scale));
  c.getContext("2d").drawImage(source, 0, 0, c.width, c.height);
  return c;
}

// Sfondo chiaro → trasparente; il tratto mantiene il suo colore e diventa
// più o meno opaco secondo quanto è scuro (bordi morbidi, niente scalini).
// Restituisce il riquadro del tratto o null se non c'è niente.
export function inkToAlpha(data, width, height, { light = 215, dark = 110 } = {}) {
  let minX = width, minY = height, maxX = -1, maxY = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      const lum = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
      const ink = lum >= light ? 0 : lum <= dark ? 1 : (light - lum) / (light - dark);
      const a = Math.round(ink * data[i + 3]);
      data[i + 3] = a;
      if (a > 40) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  return maxX < 0 ? null : { x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1 };
}

function fitInto(src, box, { width, height, padding = 0, maxUpscale = 2 }) {
  const out = document.createElement("canvas");
  out.width = width;
  out.height = height;
  const scale = Math.min((width - 2 * padding) / box.w, (height - 2 * padding) / box.h, maxUpscale);
  const w = Math.round(box.w * scale);
  const h = Math.round(box.h * scale);
  const ctx = out.getContext("2d");
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(src, box.x, box.y, box.w, box.h, Math.round((width - w) / 2), Math.round((height - h) / 2), w, h);
  return out;
}

// source: <img> o <canvas> (firma disegnata a schermo).
export function processSignature(source) {
  const c = toCanvas(source);
  const ctx = c.getContext("2d");
  const img = ctx.getImageData(0, 0, c.width, c.height);
  const box = inkToAlpha(img.data, c.width, c.height);
  if (!box) throw new Error("Non trovo una firma nell'immagine: usa un tratto scuro su sfondo chiaro.");
  ctx.putImageData(img, 0, 0);
  for (const size of [SIGNATURE_SIZE, { width: 450, height: 150 }]) {
    const url = fitInto(c, box, { ...size, padding: Math.round(size.height * 0.06) }).toDataURL("image/png");
    if (url.length <= MAX_DATA_URL) return url;
  }
  throw new Error("Firma troppo complessa da salvare: prova con una foto più nitida su sfondo bianco.");
}

export function processLogo(source) {
  const c = toCanvas(source);
  const box = { x: 0, y: 0, w: c.width, h: c.height };
  for (const max of [LOGO_MAX, { width: 400, height: 160 }]) {
    const scale = Math.min(1, max.width / box.w, max.height / box.h);
    const url = fitInto(c, box, { width: Math.round(box.w * scale), height: Math.round(box.h * scale), maxUpscale: 1 }).toDataURL("image/png");
    if (url.length <= MAX_DATA_URL) return url;
  }
  throw new Error("Logo troppo pesante: usa un'immagine più semplice o più piccola.");
}
