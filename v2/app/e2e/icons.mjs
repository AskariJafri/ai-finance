// Renders the icon files. The mark: a ceiling line with open space beneath it.
import { chromium } from "@playwright/test";
const mark = (s, pad, bg) => { const p = s * pad, w = s - 2 * p; return `<body style="margin:0;background:transparent"><svg xmlns="http://www.w3.org/2000/svg" width="${s}" height="${s}" style="display:block;background:${bg}"><rect x="${p}" y="${p}" width="${w}" height="${w * 0.15}" rx="${w * 0.075}" fill="#A9C0FF"/><rect x="${p}" y="${p + w * 0.52}" width="${w}" height="${w * 0.48}" rx="${w * 0.13}" fill="#fff"/></svg>`; };
const b = await chromium.launch();
for (const [f, s, pad, bg] of [["icon", 1024, 0.24, "#1E40AF"], ["adaptive", 1024, 0.32, "transparent"], ["favicon", 64, 0.2, "#1E40AF"]]) {
  const p = await b.newPage({ viewport: { width: s, height: s } });
  await p.setContent(mark(s, pad, bg)); await p.screenshot({ path: `assets/${f}.png`, omitBackground: true }); await p.close();
}
await b.close();
