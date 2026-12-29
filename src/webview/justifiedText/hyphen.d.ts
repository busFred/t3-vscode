declare module "hyphen/hyphen.js" {
  const createHyphenator: (
    patterns: unknown,
    options?: { readonly hyphenChar?: string; readonly minWordLength?: number },
  ) => (text: string) => string;
  export default createHyphenator;
}

declare module "hyphen/patterns/en-us.js" {
  const patterns: readonly [levels: unknown, tree: unknown, exceptions?: object];
  export default patterns;
}
