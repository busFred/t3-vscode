import { initializeGT } from "gt-i18n";

// Since T3 0.1.17 the vendored helpers render their English text with gt-i18n's `mSource`, which
// throws until GT is set up. Setup is synchronous; the promise only waits for a catalog, and
// English, the source language, loads none. Import this module for its side effect.
void initializeGT({ defaultLocale: "en", locales: ["en"] });
