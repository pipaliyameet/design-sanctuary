import multer from "multer";

const storage = multer.memoryStorage();

export const upload = multer({
  storage,
  limits: {
    fileSize: 150 * 1024 * 1024, // 150MB limit for high-res photos & 4K architectural videos
  },
  fileFilter: (_req, file, cb) => {
    // Allow images, videos, documents, zip, dwg, pdf
    cb(null, true);
  },
});
