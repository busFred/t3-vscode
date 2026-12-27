import * as Schema from "effect/Schema";

// What `t3 browser setup` and the desktop app's "Set up this computer" page put on a Linux host.

/** Set on Ubuntu 23.10+: unprivileged user namespaces need an AppArmor profile. */
export const USERNS_RESTRICTION = "/proc/sys/kernel/apparmor_restrict_unprivileged_userns";
export const APPARMOR_PROFILE_NAME = "t3-chrome-headless-shell";
export const APPARMOR_PROFILE_PATH = `/etc/apparmor.d/${APPARMOR_PROFILE_NAME}`;

/** Match Ubuntu's Chrome profile; unconfined adds nothing beyond userns. */
export const APPARMOR_PROFILE = `# Written by \`t3 browser setup\`: lets T3 Code's headless browser use Chrome's sandbox.
abi <abi/4.0>,
include <tunables/global>

profile ${APPARMOR_PROFILE_NAME} /**/tools/chrome-headless-shell/*/*/chrome-headless-shell flags=(unconfined) {
  userns,

  include if exists <local/t3-chrome-headless-shell>
}
`;

/** Ubuntu 24.04 and Debian 13 use some t64 library names; choose names available through apt. */
export const DEBIAN_PACKAGES: ReadonlyArray<ReadonlyArray<string>> = [
  ["libnss3"],
  ["libglib2.0-0t64", "libglib2.0-0"],
  ["libatk1.0-0t64", "libatk1.0-0"],
  ["libatk-bridge2.0-0t64", "libatk-bridge2.0-0"],
  ["libatspi2.0-0t64", "libatspi2.0-0"],
  ["libdbus-1-3"],
  ["libx11-6"],
  ["libxcb1"],
  ["libxcomposite1"],
  ["libxdamage1"],
  ["libxext6"],
  ["libxfixes3"],
  ["libxrandr2"],
  ["libxkbcommon0"],
  ["libgbm1"],
  ["libasound2t64", "libasound2"],
  ["libexpat1"],
];

/** Without fontconfig and a font, pages render no text. */
export const FONT_PACKAGES = ["fontconfig", "fonts-liberation"];

/**
 * What `t3 browser setup --check` prints: whether each part is missing. Which libraries are is known
 * only once the browser itself is here.
 */
export const BrowserHostCheck = Schema.fromJsonString(
  Schema.Struct({
    browser: Schema.Boolean,
    profile: Schema.Union([Schema.Boolean, Schema.Literal("unknown")]),
    libraries: Schema.Boolean,
    fonts: Schema.Boolean,
  }),
);
