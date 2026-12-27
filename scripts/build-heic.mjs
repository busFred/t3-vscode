/** The HEIC decoder is a file of its own, which only the first HEIC photo loads. Its CSP build needs no eval. */
import { cp } from 'node:fs/promises';
import { createRequire } from 'node:module';
await cp(createRequire(import.meta.url).resolve('heic-to/csp'), new URL('../dist/heic.js', import.meta.url));
console.log('Bundled the HEIC decoder.');
