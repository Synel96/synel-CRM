/*
 * Képfeltöltés, közvetlenül a böngészőből a Cloudinary-re:
 * - backendes módban (VITE_API_URL) a backend által aláírt kéréssel;
 * - különben, ha a VITE_CLOUDINARY_* be van állítva, unsigned upload presettel;
 * - egyébként kicsinyítve a böngésző tárolójába menti (data: URL).
 * Bármely bővítmény használhatja: getImageUploader().upload(file, ...).
 */
import { env } from "@/src/env";
import { getApiClient, type UploadSignature } from "./remote";

export type UploadedImage = {
  url: string;
  /** Cloudinary public_id (helyi tárolásnál null). */
  publicId: string | null;
  width: number | null;
  height: number | null;
};

/** Egy rekordhoz csatolt kép (bővítmények közösen használják). */
export interface MediaImage {
  id: string;
  /** https URL (Cloudinary vagy külső) vagy helyi tárolásnál data: URL. */
  url: string;
  /**
   * Alt (helyettesítő) szöveg: mit mutat a kép. Akadálymentesség és SEO
   * miatt minden képhez meg kell adni – a felület figyelmeztet, ha hiányzik.
   */
  alt?: string;
  /** Képaláírás (a weboldalon a kép alatt látszik; nem helyettesíti az altot). */
  caption: string;
  /** Cloudinary public_id – törléshez / szinkronhoz. */
  publicId?: string | null;
  width?: number | null;
  height?: number | null;
  /**
   * Külön borítós tartalomtípusnál: "cover" a borítókép, "inline" a szövegbe
   * szánt kép. Jelölés nélkül (régi adat) az első kép számít borítónak.
   */
  role?: "cover" | "inline";
}

/** Hány képnél hiányzik az alt szöveg. */
export function missingAltCount(images: { alt?: string }[]): number {
  return images.filter((i) => !i.alt?.trim()).length;
}

/** A kép alt attribútuma megjelenítéshez: alt szöveg, különben felirat. */
export const altOf = (img: { alt?: string; caption?: string }, fallback = "") =>
  img.alt?.trim() || img.caption?.trim() || fallback;

export type UploadOptions = {
  /** Cloudinary mappa, pl. "synel-crm/properties/RE-1001". */
  folder?: string;
  onProgress?: (percent: number) => void;
  signal?: AbortSignal;
};

export interface ImageUploader {
  provider: "cloudinary" | "local";
  upload(file: File, options?: UploadOptions): Promise<UploadedImage>;
}

/** Cloudinary ingyenes csomag: max. 10 MB / kép. */
export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;

export class UploadError extends Error {
  constructor(
    public code: "not-image" | "too-large" | "network" | "rejected" | "aborted",
    message: string
  ) {
    super(message);
  }
}

export function checkImageFile(file: File) {
  if (!file.type.startsWith("image/")) throw new UploadError("not-image", file.name);
  if (file.size > MAX_UPLOAD_BYTES) throw new UploadError("too-large", file.name);
}

// ─── Cloudinary ─────────────────────────────────────────────────────────

export type CloudinarySettings = { cloudName: string; uploadPreset: string };

export const cloudinaryUploadUrl = (cloudName: string, resourceType: "image" | "raw" = "image") =>
  `https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudName)}/${resourceType}/upload`;

/** A Cloudinary upload API válaszából a nekünk kellő mezők. */
export function parseCloudinaryResponse(status: number, body: unknown): UploadedImage {
  const b = (body ?? {}) as {
    secure_url?: string;
    public_id?: string;
    width?: number;
    height?: number;
    error?: { message?: string };
  };
  if (status < 200 || status >= 300 || !b.secure_url) {
    throw new UploadError("rejected", b.error?.message ?? `HTTP ${status}`);
  }
  return {
    url: b.secure_url,
    publicId: b.public_id ?? null,
    width: b.width ?? null,
    height: b.height ?? null,
  };
}

/** Feltöltés a Cloudinary upload API-ra (XHR a százalékos haladás miatt). */
function sendToCloudinary(
  cloudName: string,
  form: FormData,
  file: File,
  { onProgress, signal }: UploadOptions,
  resourceType: "image" | "raw" = "image"
): Promise<UploadedImage> {
  return new Promise<UploadedImage>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", cloudinaryUploadUrl(cloudName, resourceType));
    xhr.responseType = "json";
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) onProgress?.(Math.round((e.loaded / e.total) * 100));
    };
    xhr.onload = () => {
      try {
        resolve(parseCloudinaryResponse(xhr.status, xhr.response));
      } catch (err) {
        reject(err);
      }
    };
    xhr.onerror = () => reject(new UploadError("network", file.name));
    xhr.onabort = () => reject(new UploadError("aborted", file.name));
    signal?.addEventListener("abort", () => xhr.abort());
    xhr.send(form);
  });
}

/** Unsigned feltöltés egy upload presettel (backend nélküli módban). */
export function cloudinaryUploader(settings: CloudinarySettings): ImageUploader {
  return {
    provider: "cloudinary",
    upload(file, options = {}) {
      checkImageFile(file);
      const form = new FormData();
      form.append("file", file);
      form.append("upload_preset", settings.uploadPreset);
      if (options.folder) form.append("folder", options.folder);
      return sendToCloudinary(settings.cloudName, form, file, options);
    },
  };
}

/** Az aláírt feltöltés űrlapja: a fájl + az aláírt paraméterek változatlanul. */
export function signedUploadForm(file: Blob, sig: UploadSignature): FormData {
  const form = new FormData();
  form.append("file", file);
  form.append("api_key", sig.apiKey);
  form.append("signature", sig.signature);
  for (const [key, value] of Object.entries(sig.params)) form.append(key, value);
  return form;
}

/**
 * Aláírt feltöltés (backendes módban): a backend írja alá a kérést, így nem
 * kell nyilvános upload preset, és az API secret a szerveren marad.
 */
export function signedCloudinaryUploader(
  sign: (folder: string) => Promise<UploadSignature>
): ImageUploader {
  return {
    provider: "cloudinary",
    async upload(file, options = {}) {
      checkImageFile(file);
      let sig: UploadSignature;
      try {
        sig = await sign(options.folder ?? "");
      } catch (err) {
        throw new UploadError("rejected", err instanceof Error ? err.message : String(err));
      }
      return sendToCloudinary(sig.cloudName, signedUploadForm(file, sig), file, options);
    },
  };
}

/**
 * Cloudinary kép-URL transzformációval (automatikus formátum/minőség,
 * méretre vágás). Nem Cloudinary URL-t változatlanul ad vissza.
 */
export function imageUrl(url: string, size?: { width: number; height?: number }): string {
  const m = /^(https:\/\/res\.cloudinary\.com\/[^/]+\/image\/upload\/)(.+)$/.exec(url);
  if (!m) return url;
  const parts = ["f_auto", "q_auto"];
  if (size) {
    parts.push(size.height ? "c_fill" : "c_limit", `w_${size.width}`);
    if (size.height) parts.push(`h_${size.height}`);
  }
  return `${m[1]}${parts.join(",")}/${m[2]}`;
}

// ─── Helyi (böngésző) tárolás ───────────────────────────────────────────

/** Kép kicsinyítése (max. 1280 px, JPEG), hogy elférjen a böngésző tárolójában. */
async function downscale(file: File, max = 1280) {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return { url: canvas.toDataURL("image/jpeg", 0.78), width: canvas.width, height: canvas.height };
}

export function localUploader(): ImageUploader {
  return {
    provider: "local",
    async upload(file, { onProgress } = {}) {
      checkImageFile(file);
      let img;
      try {
        img = await downscale(file);
      } catch {
        throw new UploadError("not-image", file.name);
      }
      onProgress?.(100);
      return { ...img, publicId: null };
    },
  };
}

// ─── Választás ──────────────────────────────────────────────────────────

let uploader: ImageUploader | null = null;

export function getImageUploader(): ImageUploader {
  if (!uploader) {
    const api = getApiClient();
    const { VITE_CLOUDINARY_CLOUD_NAME: cloudName, VITE_CLOUDINARY_UPLOAD_PRESET: uploadPreset } =
      env;
    // Backendes módban a backend írja alá a feltöltést (nem kell preset).
    uploader = api
      ? signedCloudinaryUploader((folder) => api.signUpload(folder))
      : cloudName && uploadPreset
        ? cloudinaryUploader({ cloudName, uploadPreset })
        : localUploader();
  }
  return uploader;
}

/** Cloudinary mappanév-részlet tisztítása (ékezet, szóköz, tiltott karakterek). */
export function folderSegment(s: string) {
  return s
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .replace(/[^0-9A-Za-z_-]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

// ─── Dokumentumok (pl. szerződések) ─────────────────────────────────────

/** Feltöltött dokumentum adatai (a bővítmény ezt menti el). */
export type UploadedDocument = {
  name: string;
  /** Nyilvános URL; privát tárolásnál üres. */
  url: string;
  publicId: string | null;
  /** Privát: megnyitáshoz rövid ideig érvényes link kell (openDocument). */
  private: boolean;
  size: number;
};

export const DOCUMENT_EXTENSIONS = [
  "pdf",
  "doc",
  "docx",
  "odt",
  "jpg",
  "jpeg",
  "png",
  "webp",
  "heic",
];
/** Böngészős (helyi) tárolásnál ennél nagyobb fájl nem fér el. */
export const MAX_LOCAL_DOCUMENT_BYTES = 2 * 1024 * 1024;

export function checkDocumentFile(file: File, maxBytes = MAX_UPLOAD_BYTES) {
  const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
  if (!DOCUMENT_EXTENSIONS.includes(ext)) throw new UploadError("not-image", file.name);
  if (file.size > maxBytes) throw new UploadError("too-large", file.name);
}

export interface DocumentStore {
  /** "private": backendes, aláírt és védett tárolás; "public": nyilvános link; "local": böngésző. */
  provider: "private" | "public" | "local";
  upload(file: File, options?: UploadOptions): Promise<UploadedDocument>;
  /** Megnyitható link (privátnál a backendtől, rövid ideig érvényes). */
  open(doc: { url: string; publicId: string | null; private: boolean }): Promise<string>;
}

const readAsDataUrl = (file: File) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new UploadError("network", file.name));
    reader.readAsDataURL(file);
  });

let documentStore: DocumentStore | null = null;

export function getDocumentStore(): DocumentStore {
  if (documentStore) return documentStore;
  const api = getApiClient();
  const { VITE_CLOUDINARY_CLOUD_NAME: cloudName, VITE_CLOUDINARY_UPLOAD_PRESET: uploadPreset } =
    env;
  if (api) {
    documentStore = {
      provider: "private",
      async upload(file, options = {}) {
        checkDocumentFile(file);
        let sig: UploadSignature;
        try {
          sig = await api.signUpload(options.folder ?? "", "document");
        } catch (err) {
          throw new UploadError("rejected", err instanceof Error ? err.message : String(err));
        }
        const res = await sendToCloudinary(
          sig.cloudName,
          signedUploadForm(file, sig),
          file,
          options,
          sig.resourceType ?? "raw"
        );
        return { name: file.name, url: "", publicId: res.publicId, private: true, size: file.size };
      },
      open: (doc) =>
        doc.private && doc.publicId ? api.documentUrl(doc.publicId) : Promise.resolve(doc.url),
    };
  } else if (cloudName && uploadPreset) {
    documentStore = {
      provider: "public",
      async upload(file, options = {}) {
        checkDocumentFile(file);
        const form = new FormData();
        form.append("file", file);
        form.append("upload_preset", uploadPreset);
        if (options.folder) form.append("folder", options.folder);
        const res = await sendToCloudinary(cloudName, form, file, options, "raw");
        return {
          name: file.name,
          url: res.url,
          publicId: res.publicId,
          private: false,
          size: file.size,
        };
      },
      open: async (doc) => doc.url,
    };
  } else {
    documentStore = {
      provider: "local",
      async upload(file, { onProgress } = {}) {
        checkDocumentFile(file, MAX_LOCAL_DOCUMENT_BYTES);
        const url = await readAsDataUrl(file);
        onProgress?.(100);
        return { name: file.name, url, publicId: null, private: false, size: file.size };
      },
      open: async (doc) => doc.url,
    };
  }
  return documentStore;
}
