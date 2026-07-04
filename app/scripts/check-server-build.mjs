import { access } from "node:fs/promises";
import { createServer } from "node:net";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const serverPath = fileURLToPath(new URL("../server-dist/index.js", import.meta.url));

async function getFreePort() {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.on("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      server.close(() => {
        if (typeof address === "object" && address !== null) {
          resolve(address.port);
          return;
        }

        reject(new Error("Unable to reserve a local port for server smoke test."));
      });
    });
  });
}

function wait(ms) {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

await access(serverPath);

const port = await getFreePort();
const child = spawn(process.execPath, [serverPath], {
  env: {
    ...process.env,
    PORT: String(port),
    CLIENT_ORIGIN: "https://games.tinydreamlab.com",
  },
  stdio: ["ignore", "pipe", "pipe"],
});

let output = "";
let exited = false;
let exitCode = null;

child.stdout.on("data", (chunk) => {
  output += chunk.toString();
});

child.stderr.on("data", (chunk) => {
  output += chunk.toString();
});

child.on("exit", (code) => {
  exited = true;
  exitCode = code;
});

try {
  for (let attempt = 0; attempt < 60; attempt += 1) {
    if (exited) {
      throw new Error(`Compiled server exited early with code ${exitCode}.\n${output}`);
    }

    try {
      const response = await fetch(`http://127.0.0.1:${port}/health`);
      const body = await response.json();
      if (response.ok && body.ok === true) {
        console.log("compiled server health check passed");
        process.exitCode = 0;
        break;
      }
    } catch {
      // Server may still be starting.
    }

    await wait(100);
  }

  if (process.exitCode !== 0) {
    throw new Error(`Compiled server health check timed out.\n${output}`);
  }
} finally {
  child.kill();
}
