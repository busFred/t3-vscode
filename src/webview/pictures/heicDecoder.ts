/** The decoder is 3 MB, so it is a file of its own that only the first HEIC photo loads. */
export function loadHeicDecoder(): Promise<typeof import("heic-to/csp")> {
  return import(/* @vite-ignore */ document.body.dataset.heicUrl ?? new URL("/heic.js", window.location.href).href);
}
