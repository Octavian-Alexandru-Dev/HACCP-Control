// Signature image upload to Cloudinary ("unsigned" upload: the browser
// uploads directly to the Cloudinary bucket, no server of ours involved).
// Requires two environment variables from the Cloudinary console:
//   VITE_CLOUDINARY_CLOUD_NAME    → cloud name (top right of the Dashboard)
//   VITE_CLOUDINARY_UPLOAD_PRESET → name of an "Unsigned" upload preset
const CLOUD_NAME = import.meta.env.VITE_CLOUDINARY_CLOUD_NAME;
const UPLOAD_PRESET = import.meta.env.VITE_CLOUDINARY_UPLOAD_PRESET;

const MAX_FILE_BYTES = 2 * 1024 * 1024; // 2 MB is generous for a signature scan/photo

export async function uploadSignatureImage(file) {
  if (!CLOUD_NAME || !UPLOAD_PRESET) {
    throw new Error("Caricamento firma non configurato (mancano le variabili Cloudinary in .env).");
  }
  if (!file.type || !file.type.startsWith("image/")) {
    throw new Error("Il file scelto non è un'immagine.");
  }
  if (file.size > MAX_FILE_BYTES) {
    throw new Error("Immagine troppo grande (massimo 2 MB).");
  }

  const formData = new FormData();
  formData.append("file", file);
  formData.append("upload_preset", UPLOAD_PRESET);
  formData.append("folder", "signatures");

  let res;
  try {
    res = await fetch(`https://api.cloudinary.com/v1_1/${CLOUD_NAME}/image/upload`, {
      method: "POST",
      body: formData,
    });
  } catch {
    throw new Error("Caricamento non riuscito: controlla la connessione e riprova.");
  }

  if (!res.ok) {
    throw new Error("Caricamento non riuscito: riprova tra poco.");
  }

  const data = await res.json();
  return data.secure_url;
}
