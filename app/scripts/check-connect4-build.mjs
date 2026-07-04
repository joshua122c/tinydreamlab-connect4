import { access, readFile } from "node:fs/promises";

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

console.log("connect4 deploy build check passed");
