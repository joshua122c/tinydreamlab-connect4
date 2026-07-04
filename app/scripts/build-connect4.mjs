import { mkdir, rm, writeFile } from "node:fs/promises";

const appRoot = new URL("../", import.meta.url);
const distRoot = new URL("dist/", appRoot);

process.env.VITE_BASE_PATH = "/connect4/";
process.env.VITE_SOCKET_URL ??= "https://connect4-api.tinydreamlab.com";

await rm(distRoot, { recursive: true, force: true });

const { build } = await import("vite");
await build();

await mkdir(distRoot, { recursive: true });

await writeFile(
  new URL("_redirects", distRoot),
  [
    "/ /connect4/ 302",
    "/connect4 /connect4/ 301",
    "",
  ].join("\n"),
  "utf8",
);

await writeFile(
  new URL("index.html", distRoot),
  [
    "<!doctype html>",
    '<html lang="zh-Hant">',
    "  <head>",
    '    <meta charset="UTF-8" />',
    '    <meta name="viewport" content="width=device-width, initial-scale=1.0" />',
    '    <meta http-equiv="refresh" content="0; url=/connect4/" />',
    "    <title>四子棋 Connect Four Online</title>",
    "  </head>",
    "  <body>",
    '    <a href="/connect4/">前往四子棋 Connect Four Online</a>',
    "  </body>",
    "</html>",
    "",
  ].join("\n"),
  "utf8",
);
