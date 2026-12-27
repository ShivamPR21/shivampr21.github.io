# Shivam Pandey — Research Studio

The source for [shivampr21.com](https://shivampr21.com): a static Astro research site with a progressively enhanced WebGPU policy field, a Canvas 2D/SVG fallback, and a Markdown/MDX publishing system.

## Develop

```sh
pnpm install
pnpm dev
pnpm check
pnpm build
```

Astro emits the complete site to `dist/`. A push to `main` deploys that directory to GitHub Pages through `.github/workflows/deploy.yml`.

## Publish a note

Add a `.md` or `.mdx` file to `src/content/writing/`:

```yaml
---
title: "A precise title"
description: "One useful sentence for listings and search previews."
date: 2026-10-01
updated: 2026-10-01
author: Shivam Pandey
categories: [World Models, Systems]
series: Research Notes
seriesOrder: 1
image: /media/example-social-card.png
draft: true
---
```

Set `draft: false` when the note is ready. Inline and display mathematics use `$...$` and `$$...$$`; fenced code is syntax highlighted. MDX notes can import components such as `src/components/Figure.astro` and can embed small interactive demos without changing the article layout.

## Identity and domains

- `shivampr21.com` is the canonical personal root: research, selected work, biography, and the complete writing index.
- `/immortal-machine/` is the publication's local landing page until publication links are activated.
- The independent publication launches at `https://immortal-machine.github.io`, with `immortalmachine.co` reserved for a later domain cutover. It has its own build target and deployment repository while consuming this same `src/content/writing` collection. The original KERNELIZED articles retain their personal canonical URLs and are linked from the publication.
- Personal `public/CNAME` remains `shivampr21.com`. Publication `publication/public/CNAME` retains the intended future domain `immortalmachine.co`; GitHub Actions deployments ignore this file and use the actual repository Pages setting.
- Mark a new publication-owned article with `publication: immortal-machine`. The calculus reference is the first such article. Do not add this field to existing KERNELIZED articles unless intentionally changing their canonical ownership.

## Independent publication build

```sh
pnpm dev:publication
pnpm check:publication
pnpm build:publication
pnpm preview:publication
```

`astro.publication.config.mjs` reuses the personal build's Markdown/math pipeline while selecting the publication routes and assets under `publication/`. Output is written to `dist-publication/`. Shared articles and landing content live in `src/`; publication routes do not duplicate their Markdown.

The deployment wrapper belongs in `Immortal-Machine/immortal-machine.github.io`. Its workflow checks out this repository and runs `pnpm build:publication`. After upstream changes, run **Actions → Deploy Immortal Machine → Run workflow** in that repository with the intended upstream branch or full commit SHA in `source_ref`. Its push/manual workflow does not poll this repository or deploy automatically on source updates. A push to the wrapper's `main` builds upstream `main`.

`PUBLIC_PUBLICATION_ORIGIN` defaults to `https://immortal-machine.github.io`. Both repositories' workflows read the corresponding repository Actions variable. Keep their values equal so publication canonicals, personal listings, feeds, and redirects agree. Local builds can use the same environment variable. Initial publication requires no custom-domain setting or DNS changes.

### Publication activation

`PUBLIC_PUBLICATION_ACTIVE` defaults to false. This keeps the personal calculus article and publication landing page fully readable before the publication is live. Publication builds use `PUBLIC_PUBLICATION_ORIGIN` and only render publication-owned articles; KERNELIZED links stay on the personal domain.

After `https://immortal-machine.github.io/` and its calculus route are reachable over HTTPS, set this source repository's Actions variable **PUBLIC_PUBLICATION_ACTIVE** to `true` and redeploy the personal site. Its workflow passes the value into the build. Personal listings/feed links then use the configured publication origin, and the former personal routes become static redirects with script-assisted fragment retention, not guaranteed HTTP 301 responses. The personal sitemap omits the redirects. Turning the variable off and rebuilding restores the local fallback.

For local activation checks, prefix a build with `PUBLIC_PUBLICATION_ACTIVE=true`. Do not enable the variable merely because the publication build succeeds: the remote destination must be reachable first.

### Later custom-domain cutover

When ready to use `immortalmachine.co`, configure that exact custom domain in the **organization repository's Settings → Pages before repointing DNS**. Replace only conflicting parking records with four apex A records (`185.199.108.153`, `185.199.109.153`, `185.199.110.153`, `185.199.111.153`) and a `www` CNAME to `immortal-machine.github.io`. Preserve nameservers and unrelated records. For organization domain verification, use only GitHub's actual generated TXT challenge and retain it after verification.

Wait for validation and certificate readiness, enable HTTPS enforcement, and verify the apex homepage, calculus article, and `www` redirect. Then set **PUBLIC_PUBLICATION_ORIGIN** to `https://immortalmachine.co` in **both repositories** and redeploy the publication and personal site. Leave personal `public/CNAME` as `shivampr21.com`. See the wrapper README and [GitHub's custom-domain guidance](https://docs.github.com/en/pages/configuring-a-custom-domain-for-your-github-pages-site/managing-a-custom-domain-for-your-github-pages-site) for the full DNS table.

The GPU layer is independent of navigation and content. It scales particle count to the device, pauses while hidden or offscreen, and switches to a still composition for reduced-motion users.

## Ashby reading room

The Immortal Machine build serves the reader at `/ashby/`. Run `pnpm dev:publication` or build and preview with `pnpm build:publication` and `pnpm preview:publication`. The personal site has no reader route. Chapter metadata and original guides are in `content/`. Run `node --experimental-strip-types --test tests/*.test.mjs` to check page mapping and QR editions.

This is a nonprofit educational and research edition. The [1999 electronic edition of An Introduction to Cybernetics](https://ashby.info/Ashby-Introduction-to-Cybernetics.pdf#page=1) carries the Estate's permission notice on the first sheet. The publication build verifies the file against its recorded SHA-256 before serving it in full. The public editions are stored in `content/editions/` with their [separate rights notices](content/editions/README.md). Set `ASHBY_NONPROFIT=false` before building for a different purpose to omit both public PDFs and their transcriptions. The archive and book contents have their own rights and are excluded from the repository’s MIT license.

The 1960 *Design for a Brain* text and scan are owner-only. The public repository contains an encrypted file at `content/editions/brain.ashby`. The static route and browser check the SHA-256 digest in `src/lib/qr-edition.ts`. The owner scans a private QR or chooses its PNG or JPEG image. The browser reads the image locally, checks the work ID, fetches the encrypted edition and opens it with Web Crypto. A reload, leaving the book, manual lock or 15 inactive minutes drops the unlocked copy. Progress, bookmarks and notebook entries remain unencrypted in local storage.

Each private QR contains a random 256-bit key for a single edition. Keep it outside Git and web directories, with a secure backup. Anyone who copies the QR and the encrypted file can read that edition. Replacing an edition cannot revoke access to saved copies. Public Share codes contain links only. Sharing from *Design for a Brain* always points to the public guide.

Reading starts at printed page 1. Contents includes chapter links, a page finder and section links for *Cybernetics*. The original files retain the opening sheets and attribution. Press C for Contents or S to compare a scan with the digital text. The Scan button sits beside the page number. In full screen the title opens a floating tool panel. Tap the page or move the pointer to either edge to reveal the controls. Pin keeps them visible.

The reader has a floating navigator, keyboard and touch controls, and original interactive chapter maps under `content/maps/`. The pin keeps the navigator visible. The slider moves among printed pages, skipping blanks, or chapters in Guide. The map's visual patterns are illustrative. Each numbered point links to a chapter idea. The public editions have separate page notes and the private edition selects key terms in the browser.

The public Markdown source in `content/editions/cybernetics.md` carries the original permission statement. It is a machine transcription. Tables, symbols and OCR need checking against the scan. On macOS with Swift and Vision, regenerate the draft from the verified PDF with `uv run scripts/ashby-cybernetics.py`, then run `node --experimental-strip-types scripts/prepare-edition.mjs` and review the diff before publishing. The script uses Vision for the scanned exercise answers. Without Vision or its cached output, keep the existing edition to avoid replacing the answer key with scan links.

MathJax renders TeX in the transcription. Mermaid study diagrams and explanatory equations in `content/plates.json` are original companion material. The public guide to *Design for a Brain* includes a few brief quotations for critical discussion, cited by section and page. The 1960 book and its quotations are excluded from the software licence.

The third book, Norbert Wiener’s *God & Golem, Inc.*, is from the [MIT Press Open Access collection](https://archive.org/details/mit_press_book_9780262286152). © 1964 Massachusetts Institute of Technology. Open access supported by the MIT Libraries Open Monograph Fund. [CC BY-NC-ND 4.0](https://creativecommons.org/licenses/by-nc-nd/4.0/). The scan is unchanged. Its Markdown is a technical conversion using OCR, reflow and page markers. Preserve the original wording and attribution. The eight railway cases and diagrams appear separately in Guide.

### Restricted writing on Immortal Machine

Keep the original UTF-8 Markdown, private QR and key outside the repository and all web directories. Seal the article with a unique work ID and publish the encrypted file at `publication/public/restricted/closed-notes.bin`. Anyone with the matching QR and file can read the article, including from saved copies.

Run this from the repository root using Node 24. Supply a path to the private original outside the repository. The tool writes the QR to `~/Documents/Immortal Machine/Private/closed-notes.png` and refuses to overwrite either output.

```sh
mkdir -p publication/public/restricted
node scripts/seal-reading.mjs closed-notes "$HOME/Documents/closed-notes.md" publication/public/restricted/closed-notes.bin
shasum -a 256 publication/public/restricted/closed-notes.bin
```

Create `src/content/writing/closed-notes.md` with public metadata only. Replace the example ID, file path and digest with the values for your edition. The digest must contain 64 lowercase hexadecimal characters.

```yaml
---
title: Closed notes
description: A public introduction to the article.
date: 2026-01-15
publication: immortal-machine
restricted:
  id: closed-notes
  src: /restricted/closed-notes.bin
  digest: "<hex digest printed by shasum>"
---
```

Leave the body empty. Restricted entries appear only on the publication site. The reader displays formatted text, strips raw HTML and images, and shows links as plain text. It clears the article when the reader selects **Lock article**, leaves the page or stays idle for 15 minutes.
