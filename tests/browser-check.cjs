const { chromium } = require("playwright");
const assert = require("node:assert/strict"),
  path = require("node:path"),
  fs = require("node:fs");
const root = path.resolve(".");
const errors = [];
async function run() {
  const b = await chromium.launch({
    headless: true,
    args: ["--enable-unsafe-swiftshader"],
  });
  async function page(
    f = "index.html",
    width = 860,
    initial = {},
    tz = "Asia/Shanghai",
  ) {
    let p = await b.newPage({
      viewport: { width, height: 800 },
      timezoneId: tz,
      reducedMotion: "reduce",
    });
    p.setDefaultTimeout(15000);
    p.on("pageerror", (e) => errors.push(e.message));
    // Serve only repository files. Block external scripts and network calls.
    await p.route("**/*", (route) => {
      let url = new URL(route.request().url());
      let file = path.resolve(root, "." + decodeURIComponent(url.pathname));
      if (
        url.hostname !== "localhost" ||
        !file.startsWith(root + path.sep) ||
        !fs.existsSync(file) ||
        !fs.statSync(file).isFile()
      )
        return route.abort();
      return route.fulfill({ path: file });
    });
    await p.addInitScript((values) => {
      for (const [k, v] of Object.entries(values)) localStorage.setItem(k, v);
    }, initial);
    await p.goto("http://localhost/" + f);
    return p;
  }
  try {
    let p = await page();
    assert.match(await p.locator("#nogl p").innerText(), /未能加载/);
    assert(!(await p.locator("#loading").isVisible()));
    let src = fs.readFileSync("index.html", "utf8");
    let snippet = src.slice(
      src.indexOf("var fp = {"),
      src.indexOf(
        "document.querySelectorAll('.fp-key')",
        src.indexOf("var fp = {"),
      ),
    );
    assert(snippet.length > 0);
    await p.addScriptTag({
      content:
        "var state={mode:'fp'},canvas=document.createElement('canvas');" +
        snippet,
    });
    for (let type of ["blur", "pointercancel"]) {
      await p.keyboard.down("w");
      assert(await p.evaluate(() => fp.keys.KeyW));
      await p.evaluate((type) => {
        fp.dragging = true;
        window.dispatchEvent(new Event(type));
      }, type);
      assert(await p.evaluate(() => !fp.dragging && !fp.keys.KeyW));
      await p.keyboard.up("w");
    }
    assert.deepEqual(errors, []);
  } finally {
    await b.close();
  }
}
run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
