# Web app

This folder holds the browser redaction engine.

Phase 1 is the TypeScript matcher. Phase 2 adds the text-layer PDF path:
pdf.js extracts words, the matcher finds hits, each page is flattened to
an image with black boxes, and pdf-lib writes the output PDF. Phase 3
adds OCR for pages with little or no text. Phase 4 adds the verification
page. Analysis stays locked until every output page is marked checked.
Phase 5 bundles a dated 38 CFR Part 4 snapshot and a section lookup.
The snapshot issue date is shown on the page. This build has no live
refresh button. Phase 6 adds analysis with the user's own AI provider key
(Anthropic, OpenAI, or OpenRouter). Only redacted text is sent to the
AI provider the user chooses. The default Anthropic model is
claude-sonnet-5-6. The key stays in memory unless the user opts in to
storage. A cost estimate is shown before any call. Tests use a mocked
client. No live API call was made.

OCR fixture results, measured in headless Chrome over HTTP with
tesseract.js 7.0.0 and eng traineddata 4.0.0_best_int:

- mild scans: 33/33
- moderate scans: 33/33
- severe scans: 31/33
- overall: 97/99

The two misses were severe scans of `07 June 1985` and
`Quinlan B. Testerman`. These are fixture results from this browser OCR
path. They are not the Python tool's numbers, and they are not a
measurement on real records. Output pages from this run had no text
layer.

Run the fixture tests from this folder:

```
npm install
npm test
npm run parity
npm run ocr
npm run verify-ui
```

`npm test` runs the matcher cases, the clinical filler check, the
common-word surname cases, the Python comparison, and the 99-page
text-layer PDF gate. The PDF gate checks that each secret is gone from
the output and that output pages have no text layer. `npm run ocr`
rebuilds the scan fixture, runs tesseract.js in headless Chrome over
HTTP, and scores the flattened output. `npm run verify-ui` opens the
page in headless Chrome and checks that analysis stays locked until
every page is marked checked.
