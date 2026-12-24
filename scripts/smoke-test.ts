// Starts the production build with `vike preview` and checks that every route responds as expected.
// Run `bun run build` first.
const ORIGIN = "http://localhost:4173";
const START_TIMEOUT_MS = 60_000;
const ROUTES = [
  { path: "/", status: 200 },
  { path: "/works", status: 200 },
  { path: "/history", status: 200 },
  { path: "/business-card", status: 200 },
  { path: "/smoke-test-not-found", status: 404 },
];

const waitForServer = async () => {
  const deadline = Date.now() + START_TIMEOUT_MS;
  while (Date.now() < deadline) {
    if (server.exitCode !== null) throw new Error("The preview server exited early");
    try {
      await fetch(ORIGIN);
      return;
    } catch {
      await Bun.sleep(500);
    }
  }
  throw new Error("The preview server did not start in time");
};

const checkRoute = async ({ path, status }: (typeof ROUTES)[number]) => {
  const response = await fetch(`${ORIGIN}${path}`);
  const html = await response.text();
  const ok = response.status === status && html.includes("Yuki Osada");
  console.log(`${ok ? "OK  " : "FAIL"} ${path} -> ${response.status} (expected ${status})`);
  return ok;
};

const server = Bun.spawn(["node_modules/.bin/vike", "preview", "--port", "4173"], {
  stdout: "inherit",
  stderr: "inherit",
});

let passed = false;
try {
  await waitForServer();
  const results = await Promise.all(ROUTES.map(checkRoute));
  passed = results.every(Boolean);
} catch (error) {
  console.error(error);
} finally {
  server.kill();
  await server.exited;
}

process.exit(passed ? 0 : 1);

export {};
