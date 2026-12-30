// node shots.mjs <out-prefix> <v1,v2,...>   story-clock stills
import { launchHeadlessBrowser } from "../../core/render/browser.mjs"; import { startStaticServer, REPO_ROOT } from "../../core/render/server.mjs";
const [out, list] = process.argv.slice(2), srv = await startStaticServer({ rootDir: REPO_ROOT }), b = await launchHeadlessBrowser(), p = await (await b.newContext({ viewport: { width: 1920, height: 1080 } })).newPage();
p.on("console", m => ["error","warning"].includes(m.type()) && console.log(m.text().slice(0, 400))); p.on("pageerror", e => console.log("ERR", e.stack.slice(0,600)));
await p.goto(`${srv.baseUrl}/projects/hawai-jahaz-masti/index.html?capture=1`); await p.waitForFunction(() => window.READY === true, null, { timeout: 120000 });
for (const v of list.split(",")) { const t0 = Date.now(); await p.evaluate(v => seekTo(TOFILM(v)), +v); await p.screenshot({ path: `${out}${v}.jpg`, type: "jpeg", quality: 80 }); console.log(v, Date.now() - t0, "ms"); }
await b.close(); await srv.close();
