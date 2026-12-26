// Starts the production build with `vike preview` and checks that every route responds as expected and that the site
// works in a browser. Run `bun run build` first; needs agent-browser and Chromium (`nix develop`).

// A free port chosen by the OS. On a fixed port, the server of another project could be tested in place of this build.
const getFreePort = async () => {
  const probe = Bun.serve({ port: 0, fetch: () => new Response() });
  const { port } = probe;
  await probe.stop(true);
  return port;
};

const PORT = await getFreePort();
const ORIGIN = `http://localhost:${PORT}`;
const START_TIMEOUT_MS = 60_000;
// agent-browser stops waiting for a response after about 30 seconds, and older versions then send the command again: stay
// below that
const BROWSER_TIMEOUT_MS = 20_000;
const ROUTES = [
  { path: "/", status: 200 },
  { path: "/works", status: 200 },
  { path: "/history", status: 200 },
  { path: "/business-card", status: 200 },
  { path: "/smoke-test-not-found", status: 404 },
];

// Each check needs client-side JavaScript to work, which the responses above cannot show.
// The steps are agent-browser commands. They run in order, in the same tab.
const BROWSER_CHECKS = [
  {
    name: "the lambda rain is drawn",
    steps: [
      ["open", ORIGIN],
      [
        "wait",
        "--fn",
        `(() => {
          const canvas = document.querySelector("canvas");
          const pixels = canvas?.getContext("2d").getImageData(0, 0, canvas.width, canvas.height).data;
          return pixels?.some((value) => value !== 0) ?? false;
        })()`,
      ],
    ],
  },
  {
    // Continues on the home page. `smokeTest` is lost if the browser loads the next page itself instead of navigating
    // on the client
    name: "a link opens the next page with the transition",
    steps: [
      ["eval", "window.smokeTest = true"],
      ["click", 'a[href="/works/"]'],
      [
        "wait",
        "--fn",
        `window.smokeTest && location.pathname.startsWith("/works") &&
          document.querySelector('input[type="search"]') !== null &&
          getComputedStyle(document.querySelector("main.layout-content")).opacity === "1"`,
      ],
    ],
  },
  {
    // The server always renders all works. Only the client applies the keywords
    name: "the search filters the works",
    steps: [
      ["open", `${ORIGIN}/works?keywords=qqqqqqqqqqqq`],
      ["wait", "--text", "No works found."],
    ],
  },
];

const server = Bun.spawn(["node_modules/.bin/vike", "preview", "--port", `${PORT}`], {
  // Its own process group, so that the processes it starts are stopped with it
  detached: true,
  stdin: "ignore",
  stdout: "inherit",
  stderr: "inherit",
});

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

const browser = async (...args: string[]) => {
  const command = Bun.spawn(["agent-browser", ...args], {
    env: {
      ...process.env,
      AGENT_BROWSER_SESSION: `website-smoke-test-${PORT}`,
      AGENT_BROWSER_DEFAULT_TIMEOUT: `${BROWSER_TIMEOUT_MS}`,
    },
    stdin: "ignore",
    stdout: "inherit",
    stderr: "inherit",
  });
  return (await command.exited) === 0;
};

const runSteps = async (steps: string[][]) => {
  for (const step of steps) {
    if (!(await browser(...step))) return false;
  }
  return true;
};

const checkBrowser = async () => {
  try {
    let passed = true;
    for (const { name, steps } of BROWSER_CHECKS) {
      const ok = await runSteps(steps);
      if (!ok) {
        await browser("console");
        await browser("errors");
      }
      console.log(`${ok ? "OK  " : "FAIL"} ${name}`);
      passed &&= ok;
    }
    return passed;
  } finally {
    await browser("close");
  }
};

let passed = false;
try {
  await waitForServer();
  const routes = await Promise.all(ROUTES.map(checkRoute));
  const browserPassed = await checkBrowser();
  passed = browserPassed && routes.every(Boolean);
} catch (error) {
  console.error(error);
} finally {
  if (server.exitCode === null) process.kill(-server.pid);
  await server.exited;
}

process.exit(passed ? 0 : 1);

export {};
