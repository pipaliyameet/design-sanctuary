import multer from "multer";
import path from "path";

const storage = multer.memoryStorage();

const ALLOWED_MIME_PREFIXES = ["image/", "video/"];
const ALLOWED_EXACT_MIMES = new Set([
  "application/pdf",
  "application/zip",
  "application/x-zip-compressed",
  "application/acad",
  "application/x-acad",
  "application/dwg",
  "image/vnd.dwg",
]);
const ALLOWED_EXTENSIONS = new Set([
  ".jpg", ".jpeg", ".png", ".webp", ".avif", ".gif", ".heic", ".heif",
  ".mp4", ".mov", ".webm", ".m4v",
  ".pdf", ".zip", ".dwg",
]);

export const upload = multer({
  storage,
  limits: {
    fileSize: 150 * 1024 * 1024, // 150MB limit for high-res photos & 4K architectural videos
  },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname || "").toLowerCase();
    const mime = (file.mimetype || "").toLowerCase();
    const mimeAllowed =
      ALLOWED_MIME_PREFIXES.some((prefix) => mime.startsWith(prefix)) || ALLOWED_EXACT_MIMES.has(mime);
    const extAllowed = ext ? ALLOWED_EXTENSIONS.has(ext) : true;

    if (mimeAllowed && extAllowed) {
      cb(null, true);
    } else {
      cb(new Error(`Unsupported file type (${mime || ext || "unknown"}).`));
    }
  },
});
