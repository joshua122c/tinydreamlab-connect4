import { access, readFile, readdir } from "node:fs/promises";

const requiredFiles = [
  "dist/index.html",
  "dist/_redirects",
  "dist/connect4/index.html",
  "dist/connect4/assets/game-logo.png",
  "dist/connect4/assets/avatar-a.png",
  "dist/connect4/assets/avatar-b.png",
];

async function assertFile(path) {
  try {
    await access(path);
  } catch {
    throw new Error(`Missing required build file: ${path}`);
  }
}

for (const file of requiredFiles) {
  await assertFile(file);
}

const redirects = await readFile("dist/_redirects", "utf8");
if (!redirects.includes("/ /connect4/ 302") || !redirects.includes("/connect4 /connect4/ 301")) {
  throw new Error("dist/_redirects is missing the connect4 redirect rules.");
}

const index = await readFile("dist/connect4/index.html", "utf8");
if (!index.includes("/connect4/assets/")) {
  throw new Error("dist/connect4/index.html is not loading assets from /connect4/assets/.");
}

const assetFiles = await readdir("dist/connect4/assets");
const jsFiles = assetFiles.filter((file) => file.endsWith(".js"));
const jsBundle = (
  await Promise.all(jsFiles.map((file) => readFile(`dist/connect4/assets/${file}`, "utf8")))
).join("\n");

if (jsBundle.includes("BASE_URL") || jsBundle.includes("VITE_SOCKET_URL")) {
  throw new Error("Runtime bundle still reads Vite env dynamically instead of using build-time values.");
}

if (!jsBundle.includes("/connect4/") || !jsBundle.includes("assets/game-logo.png")) {
  throw new Error("Runtime bundle is missing the /connect4 asset base for logo/avatar URLs.");
}

if (!jsBundle.includes("https://connect4-api.tinydreamlab.com")) {
  throw new Error("Runtime bundle is missing the production Socket.IO server URL.");
}

console.log("connect4 deploy build check passed");
