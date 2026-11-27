import { uploadFileToDrive } from "../src/services/googleDrive.service.js";

async function testUploadToNewFolder() {
  console.log("=== Testing uploadFileToDrive to Right-Angle-Design-Studio folder ===");
  // Create a 1x1 png pixel buffer
  const sampleBuffer = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
    "base64",
  );

  try {
    const res = await uploadFileToDrive({
      buffer: sampleBuffer,
      fileName: "test-studio-pixel.png",
      mimeType: "image/png",
      projectTitle: "Verification Test",
      isPublic: true,
    });
    console.log("🎉 UPLOAD SUCCESSFUL TO GOOGLE DRIVE!");
    console.log("  File ID:", res.fileId);
    console.log("  Target Folder ID:", res.driveFolderId);
    console.log("  Direct CDN URL:", res.directUrl);
    console.log("  Thumbnail URL:", res.thumbnailUrl);
    return res.fileId;
  } catch (err: any) {
    console.error("❌ Upload failed:", err.message);
    throw err;
  }
}

testUploadToNewFolder()
  .then(() => process.exit(0))
  .catch(() => process.exit(1));
