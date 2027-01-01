# Web app

This folder holds the browser redaction engine.

Phase 1 is the TypeScript matcher. Phase 2 adds the text-layer PDF path:
pdf.js extracts words, the matcher finds hits, each page is flattened to
an image with black boxes, and pdf-lib writes the output PDF.

Run the fixture tests from this folder:

```
npm install
npm test
npm run parity
```

`npm test` runs the matcher cases, the clinical filler check, the
common-word surname cases, the Python comparison, and the 99-page
text-layer PDF gate. The PDF gate checks that each secret is gone from
the output and that output pages have no text layer.
