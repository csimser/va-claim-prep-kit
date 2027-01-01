# Web matcher, phase 1

This folder holds the TypeScript port of the redaction matcher. It has no
UI, PDF, or OCR code yet.

Run the fixture tests from this folder:

```
npm install
npm test
npm run parity
```

`npm test` runs the 99 matcher cases, the clinical filler check, the
common-word surname cases, and a Python-versus-TypeScript boxed-token
comparison. `npm run parity` runs only that comparison.
