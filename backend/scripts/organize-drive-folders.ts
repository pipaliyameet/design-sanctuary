import { google } from "googleapis";
import { env } from "../src/config/env.js";

async function organizeDrive() {
  console.log("=== Google Drive Organization: Moving loose photos to generalPhoto ===");

  // Setup Service Account client
  let saDrive: any = null;
  if (env.GOOGLE_CLIENT_EMAIL && env.GOOGLE_PRIVATE_KEY) {
    let key = env.GOOGLE_PRIVATE_KEY;
    if (key.startsWith('"') && key.endsWith('"')) {
      try { key = JSON.parse(key); } catch {}
    }
    key = key.replace(/\\n/g, "\n");
    const saAuth = new google.auth.JWT({
      email: env.GOOGLE_CLIENT_EMAIL,
      key,
      scopes: ["https://www.googleapis.com/auth/drive"],
    });
    saDrive = google.drive({ version: "v3", auth: saAuth });
  }

  // Setup OAuth client if present
  let oauthDrive: any = null;
  if (env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET && env.GOOGLE_REFRESH_TOKEN) {
    const oauth2Client = new google.auth.OAuth2(env.GOOGLE_CLIENT_ID, env.GOOGLE_CLIENT_SECRET);
    oauth2Client.setCredentials({ refresh_token: env.GOOGLE_REFRESH_TOKEN });
    oauthDrive = google.drive({ version: "v3", auth: oauth2Client });
  }

  const clients = [
    ...(saDrive ? [{ name: "Service Account", client: saDrive }] : []),
    ...(oauthDrive ? [{ name: "OAuth 2.0", client: oauthDrive }] : []),
  ];

  if (clients.length === 0) {
    console.error("❌ No Google Drive client available (neither Service Account nor OAuth).");
    process.exit(1);
  }

  const targetFolderId = "1ix9RDbXHK0JVqsxPyfxYL8M1bCdHdBze"; // Right Angle folder
  console.log(`📁 Target Parent Folder ID: ${targetFolderId}`);

  // Test which client has access
  let activeClient: any = null;
  let activeName = "";

  for (const { name, client } of clients) {
    try {
      const res = await client.files.get({
        fileId: targetFolderId,
        fields: "id, name, capabilities",
        supportsAllDrives: true,
      });
      console.log(`✅ Connected with ${name}: Folder "${res.data.name}"`);
      activeClient = client;
      activeName = name;
      break;
    } catch (err: any) {
      console.warn(`⚠️ Client ${name} cannot access target folder: ${err?.message}`);
    }
  }

  if (!activeClient) {
    console.error("❌ None of the available clients could access the target folder.");
    process.exit(1);
  }

  // 1. Check or create `generalPhoto` subfolder
  let generalPhotoFolderId = "";
  try {
    const listRes = await activeClient.files.list({
      q: `'${targetFolderId}' in parents and name = 'generalPhoto' and mimeType = 'application/vnd.google-apps.folder' and trashed = false`,
      fields: "files(id, name)",
      supportsAllDrives: true,
      includeItemsFromAllDrives: true,
    });

    if (listRes.data.files && listRes.data.files.length > 0) {
      generalPhotoFolderId = listRes.data.files[0].id;
      console.log(`📂 Found existing "generalPhoto" folder: ${generalPhotoFolderId}`);
    } else {
      console.log(`➕ Creating new "generalPhoto" folder under ${targetFolderId}...`);
      const createRes = await activeClient.files.create({
        requestBody: {
          name: "generalPhoto",
          mimeType: "application/vnd.google-apps.folder",
          parents: [targetFolderId],
        },
        fields: "id, name",
        supportsAllDrives: true,
      });
      generalPhotoFolderId = createRes.data.id;
      console.log(`✅ Created "generalPhoto" folder with ID: ${generalPhotoFolderId}`);
    }
  } catch (err: any) {
    console.error("❌ Error finding or creating 'generalPhoto' folder:", err?.message);
    process.exit(1);
  }

  // 2. Fetch all files currently directly in the root of targetFolderId
  console.log(`🔍 Listing files in ${targetFolderId}...`);
  const looseFiles: any[] = [];
  let pageToken: string | undefined = undefined;

  do {
    const res: any = await activeClient.files.list({
      q: `'${targetFolderId}' in parents and mimeType != 'application/vnd.google-apps.folder' and trashed = false`,
      fields: "nextPageToken, files(id, name, mimeType, parents)",
      pageSize: 100,
      pageToken,
      supportsAllDrives: true,
      includeItemsFromAllDrives: true,
    });

    if (res.data.files) {
      looseFiles.push(...res.data.files);
    }
    pageToken = res.data.nextPageToken || undefined;
  } while (pageToken);

  console.log(`📸 Found ${looseFiles.length} loose files to move into "generalPhoto".`);

  if (looseFiles.length === 0) {
    console.log("✨ All files are already organized in subfolders!");
    console.log(`🔗 generalPhoto Folder URL: https://drive.google.com/drive/folders/${generalPhotoFolderId}`);
    return;
  }

  // 3. Move each file into generalPhotoFolderId
  let movedCount = 0;
  let failedCount = 0;

  for (let i = 0; i < looseFiles.length; i++) {
    const file = looseFiles[i];
    try {
      await activeClient.files.update({
        fileId: file.id,
        addParents: generalPhotoFolderId,
        removeParents: targetFolderId,
        supportsAllDrives: true,
        fields: "id, name, parents",
      });
      movedCount++;
      if (movedCount % 10 === 0 || movedCount === looseFiles.length) {
        console.log(`   [${movedCount}/${looseFiles.length}] Moved: ${file.name}`);
      }
    } catch (err: any) {
      console.error(`   ❌ Failed to move ${file.name} (${file.id}):`, err?.message);
      failedCount++;
    }
  }

  console.log("\n==================================================");
  console.log(`🎉 Organization Complete!`);
  console.log(`   Successfully moved: ${movedCount} files`);
  if (failedCount > 0) {
    console.log(`   Failed: ${failedCount} files`);
  }
  console.log(`📂 generalPhoto Folder ID: ${generalPhotoFolderId}`);
  console.log(`🔗 Folder Link: https://drive.google.com/drive/folders/${generalPhotoFolderId}`);
  console.log("==================================================");
}

organizeDrive().catch((err) => {
  console.error("Unhandled error:", err);
  process.exit(1);
});
