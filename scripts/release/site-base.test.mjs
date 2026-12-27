import assert from "node:assert/strict"
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { describe, it } from "node:test"
import { fixBasePath, rewrite } from "./site-base.mjs"

// ZOMBIES: Zero, One, Many, Boundaries apply.
describe("site-base", () => {
  const o = "https://razcue.github.io"
  it("website.R1.S2 absolute URLs in text outputs get the base path, once", () => {
    const text = `- [a](${o}/raw/en.md)\n- [b](${o}/llms-full.txt)\n`
    const fixed = rewrite("llms.txt", text, o, "/agent-kit/")
    assert.equal(fixed, `- [a](${o}/agent-kit/raw/en.md)\n- [b](${o}/agent-kit/llms-full.txt)\n`)
    assert.equal(rewrite("llms.txt", fixed, o, "/agent-kit/"), fixed, "Boundaries: already prefixed stays")
  })
  it("website.R1.S2 the hard-coded favicon link and absolute same-origin URLs in HTML get the base path", () => {
    assert.equal(rewrite("x.html", '<link rel="icon" href="/favicon.ico">', o, "/agent-kit/"), '<link rel="icon" href="/agent-kit/favicon.ico">')
    assert.equal(
      rewrite("x.html", `<link rel="canonical" href="${o}/es/cli"><meta property="og:url" content="${o}/agent-kit/es/cli"><a href="https://github.com/x">`, o, "/agent-kit/"),
      `<link rel="canonical" href="${o}/agent-kit/es/cli"><meta property="og:url" content="${o}/agent-kit/es/cli"><a href="https://github.com/x">`,
    )
  })
  it("website.R1.S4 social images written with the base path twice get it once", () => {
    const meta = (url) => `<meta property="og:image" content="${url}"><meta name="twitter:image" content="${url}">`
    const fixed = rewrite("en.html", meta(`${o}/agent-kit/agent-kit/_og/s/o_1.png`), o, "/agent-kit/")
    assert.equal(fixed, meta(`${o}/agent-kit/_og/s/o_1.png`))
    assert.equal(rewrite("en.html", fixed, o, "/agent-kit/"), fixed, "Boundaries: a correct one stays")
    const repo = `${o}/agent-kit/agent-kit-tips`
    assert.equal(rewrite("en.html", repo, o, "/agent-kit/"), repo, "Boundaries: a page that starts with the same word stays")
  })
  it("Zero: base / changes nothing", () => assert.equal(rewrite("llms.txt", `${o}/raw/a.md`, o, "/"), `${o}/raw/a.md`))
  it("Many: walks the output folder and reports changed files", () => {
    const dir = mkdtempSync(join(tmpdir(), "ak-base-"))
    mkdirSync(join(dir, "en"))
    writeFileSync(join(dir, "llms.txt"), `${o}/raw/a.md`)
    writeFileSync(join(dir, "en", "a.html"), '<link href="/favicon.ico">')
    writeFileSync(join(dir, "app.js"), `${o}/x`)
    assert.deepEqual(fixBasePath(dir, o, "/agent-kit/").sort(), ["en/a.html", "index.html", "llms.txt"])
    assert.equal(readFileSync(join(dir, "app.js"), "utf8"), `${o}/x`, "other files untouched")
  })
})

describe("site-base root page", async () => {
  const { pickLocale, rootPage } = await import("./site-base.mjs")
  it("channels.R2.S1 a root index.html is written that redirects without JavaScript", () => {
    const dir = mkdtempSync(join(tmpdir(), "ak-root-"))
    mkdirSync(join(dir, "en"))
    assert.deepEqual(fixBasePath(dir, "https://razcue.github.io", "/agent-kit/").includes("index.html"), true)
    const html = readFileSync(join(dir, "index.html"), "utf8")
    assert.match(html, /<meta http-equiv="refresh" content="0; url=\/agent-kit\/en">/)
    assert.match(html, /<link rel="canonical" href="https:\/\/razcue\.github\.io\/agent-kit\/en">/)
    assert.equal(rootPage("/agent-kit/", "https://razcue.github.io"), html)
  })
  it("channels.R2.S3 the root sends to pages GitHub Pages serves, and the old address with a slash works", () => {
    const dir = mkdtempSync(join(tmpdir(), "ak-slash-"))
    for (const l of ["en", "es"]) {
      mkdirSync(join(dir, l))
      writeFileSync(join(dir, `${l}.html`), `<p>${l}</p>`)
    }
    const changed = fixBasePath(dir, "https://razcue.github.io", "/agent-kit/")
    assert.doesNotMatch(readFileSync(join(dir, "index.html"), "utf8"), /\/e[ns]\/["']| \+ "\/"/)
    for (const l of ["en", "es"]) {
      assert.ok(changed.includes(join(l, "index.html")))
      assert.equal(readFileSync(join(dir, l, "index.html"), "utf8"), `<p>${l}</p>`)
    }
  })
  it("channels.R2.S2 Spanish browsers land in Spanish, others in English", () => {
    assert.equal(pickLocale(["es-ES", "en"]), "es")
    assert.equal(pickLocale(["fr", "de"]), "en")
    assert.equal(pickLocale([]), "en")
  })
})
