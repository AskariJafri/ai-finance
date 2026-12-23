import { chromium } from "@playwright/test";
const [email, out] = process.argv.slice(2);
const b = await chromium.launch(); const errs = [];
async function tour(name, viewport, colorScheme) {
  const c = await b.newContext({ viewport, colorScheme }); c.setDefaultTimeout(8000); const p = await c.newPage();
  p.on("console", (m) => m.type() === "error" && errs.push(`${name} ${p.url()} ${m.text().slice(0, 260)}`)); p.on("pageerror", (e) => errs.push(`${name} ${p.url()} PAGE ${e.message.slice(0, 260)}`));
  const shot = async (n) => { await p.waitForTimeout(150); await p.screenshot({ path: `${out}/${name}-${n}.png` }); };
  await p.goto("http://127.0.0.1:8081/"); await shot("landing");
  await p.goto("http://127.0.0.1:8081/pricing"); await shot("pricing");
  await p.goto("http://127.0.0.1:8081/sign-in");
  await p.getByLabel("Email").fill(email); await p.getByLabel("Password").fill("correct horse"); await p.getByRole("button", { name: "Sign in" }).click();
  await p.waitForURL(/welcome|today/); await shot("first");
  if (name === "phone" && p.url().includes("welcome")) { await p.getByRole("button", { name: "See my headroom" }).click(); await p.waitForURL(/today/); }
  for (const r of ["today", "review", "activity", "plan", "plan?tab=goals", "plan?tab=bills", "wealth", "wealth?tab=invest", "wealth?tab=orders", "wealth?tab=analysis", "wealth?tab=practice", "ask", "settings", "import"]) {
    await p.goto("http://127.0.0.1:8081/" + r); await p.waitForLoadState("networkidle").catch(()=>{}); await p.waitForTimeout(250);
    const w = await p.evaluate(() => [document.documentElement.scrollWidth, innerWidth]); if (w[0] > w[1]) errs.push(`${name} ${r} OVERFLOW ${w}`);
    await shot(r.replace(/\W+/g, "_"));
  }
  await c.close();
}
await tour("phone", { width: 390, height: 844 }, "light").catch((e) => errs.push(e.message.slice(0, 300)));
await Promise.all([tour("desk", { width: 1440, height: 900 }, "light"), tour("dark", { width: 390, height: 844 }, "dark")]).catch((e) => errs.push(e.message.slice(0, 300)));
await b.close(); console.log([...new Set(errs)].join("\n") || "no console errors");
