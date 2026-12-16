// Capture the README images and animations from a running demo page.
// usage: node scripts/capture.cjs <demo url> <out dir> [only,...]
// Requires Playwright with Chromium (PLAYWRIGHT_CHROME may point at a browser binary).
// Animations are saved as frame folders; scripts/animate.py turns them into WebP.
const {chromium} = require('playwright');
const fs = require('fs');
const path = require('path');

const [url, out, only] = process.argv.slice(2);
if (!url || !out) { console.error('usage: node scripts/capture.cjs <demo url> <out dir> [only,...]'); process.exit(2); }
const want = only ? new Set(only.split(',')) : null;
const W = 1440, H = 900, DPR = 1.5;
fs.mkdirSync(out, {recursive: true});
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function open(browser, theme = 'light', size = {width: W, height: H}) {
  const ctx = await browser.newContext({viewport: size, deviceScaleFactor: DPR, colorScheme: theme});
  const page = await ctx.newPage();
  await page.addInitScript(t => {
    try { localStorage.setItem('atlas.guide.seen', '1'); localStorage.setItem('demo.theme', t); } catch {}
  }, theme);
  // The demo is read-only. Abort anything that is not a GET, so a capture can never write.
  await page.route('**/*', r => r.request().method() === 'GET' ? r.continue() : r.abort());
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(url);
  await page.waitForFunction(() => window.demoAtlas?.graph?.initialized, null, {timeout: 60000});
  await page.mouse.move(W - 4, H - 4);
  await sleep(2500);
  return {ctx, page, errors};
}

const lens = (page, name) => page.evaluate(n => window.demoAtlas.graph.setLens(n), name);
const settle = (page, ms = 2600) => page.waitForTimeout(ms);
const shot = (page, name) => page.screenshot({path: path.join(out, name + '.png')});
async function record(page, name, act) {
  const dir = path.join(out, name + '.frames');
  fs.rmSync(dir, {recursive: true, force: true}); fs.mkdirSync(dir, {recursive: true});
  const cdp = await page.context().newCDPSession(page);
  const frames = [];
  cdp.on('Page.screencastFrame', async f => {
    const file = String(frames.length).padStart(4, '0') + '.jpg';
    fs.writeFileSync(path.join(dir, file), Buffer.from(f.data, 'base64'));
    frames.push({file, t: f.metadata.timestamp});
    await cdp.send('Page.screencastFrameAck', {sessionId: f.sessionId}).catch(() => {});
  });
  await cdp.send('Page.startScreencast', {format: 'jpeg', quality: 92, maxWidth: 1080, maxHeight: 675, everyNthFrame: 1});
  const start = Date.now();
  await act();
  await cdp.send('Page.stopScreencast');
  fs.writeFileSync(path.join(dir, 'frames.json'), JSON.stringify({frames, wall: Date.now() - start}));
  console.log(name, frames.length, 'frames');
}

(async () => {
  const browser = await chromium.launch({executablePath: process.env.PLAYWRIGHT_CHROME || undefined, headless: true});
  const jobs = {
    async still() {
      const {page, errors} = await open(browser);
      await shot(page, 'terrain-light');
      for (const l of ['terrain', 'network', 'river', 'time', 'semantic']) { await lens(page, l); await settle(page); await shot(page, 'lens-' + l); }
      if (errors.length) console.error('errors', errors);
    },
    async dark() {
      const {page} = await open(browser, 'dark');
      await shot(page, 'terrain-dark');
      for (const l of ['network', 'river']) { await lens(page, l); await settle(page); await shot(page, l + '-dark'); }
    },
    // A topic whose stage is still unverified and whose orientation the agent only suggests:
    // the detail panel shows every attribute with its epistemic status and source.
    async detail() {
      const {page} = await open(browser);
      await page.evaluate(() => { const g = window.demoAtlas.graph; g.reveal(g.byId.get('eddy-rim')); });
      await settle(page, 1800);
      const facts = page.locator('details.atlas-evidence summary');
      await shot(page, 'detail');
      if (await facts.count()) {
        await facts.first().click(); await settle(page, 500);
        await page.locator('details.atlas-evidence').first().evaluate(e => e.scrollIntoView({block: 'start'}));
        await settle(page, 600);
      }
      await shot(page, 'detail-facts');
    },
    async near() {
      const {page} = await open(browser);
      const at = await page.evaluate(() => {
        const g = window.demoAtlas.graph, n = [...g.byId.values()].find(n => n.kind === 'group' && n.name.includes('床面'));
        const r = g.canvas.getBoundingClientRect(), [x, y] = g.pos(n.x, n.y); return [r.left + x, r.top + y];
      });
      await page.mouse.move(...at);
      for (let i = 0; i < 9; i++) { await page.mouse.wheel(0, -120); await sleep(90); }
      await page.mouse.move(W - 4, H - 4);
      await settle(page, 3200);
      await shot(page, 'near-cards');
    },
    async layers() {
      const {page} = await open(browser);
      await page.getByRole('button', {name: '图层与图例'}).click();
      await settle(page, 900);
      await shot(page, 'layers-panel');
    },
    async zooming() {
      const {page} = await open(browser);
      const at = await page.evaluate(() => {
        const g = window.demoAtlas.graph, n = [...g.byId.values()].find(n => n.kind === 'group' && n.name.includes('床面'));
        const r = g.canvas.getBoundingClientRect(), [x, y] = g.pos(n.x, n.y); return [r.left + x, r.top + y];
      });
      await page.mouse.move(...at);
      await record(page, 'zoom-in', async () => {
        await sleep(700);
        for (let i = 0; i < 16; i++) { await page.mouse.wheel(0, -100); await sleep(140); }
        await sleep(2600);
        for (let i = 0; i < 16; i++) { await page.mouse.wheel(0, 100); await sleep(90); }
        await sleep(1500);
      });
    },
    async focusing() {
      const {page} = await open(browser);
      await record(page, 'focus-topic', async () => {
        await sleep(700);
        for (const id of ['eddy-rim', 'mud-memory']) {
          const at = await page.evaluate(id => {
            const g = window.demoAtlas.graph, n = g.byId.get(id);
            const r = g.canvas.getBoundingClientRect(), [x, y] = g.pos(n.x, n.y); return [r.left + x, r.top + y];
          }, id);
          await page.mouse.move(at[0] - 60, at[1] + 40); await page.mouse.move(at[0], at[1], {steps: 12});
          await sleep(1300); await page.mouse.click(at[0], at[1]); await sleep(2600);
        }
        await page.keyboard.press('Escape'); await sleep(1200);
      });
    },
    async switching() {
      const {page} = await open(browser);
      await record(page, 'switch-lenses', async () => {
        await sleep(600);
        for (const l of ['network', 'river', 'time', 'semantic', 'terrain']) { await lens(page, l); await sleep(1900); }
      });
    },
  };
  for (const [name, job] of Object.entries(jobs)) if (!want || want.has(name)) await job();
  await browser.close();
})().catch(e => { console.error(e); process.exit(1); });
