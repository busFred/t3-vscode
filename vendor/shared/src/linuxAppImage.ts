import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as FileSystem from "effect/FileSystem";
import * as Path from "effect/Path";
import * as Schema from "effect/Schema";
import * as ChildProcess from "effect/process/ChildProcess";
import * as ChildProcessSpawner from "effect/process/ChildProcessSpawner";
import { readCliShimRuntime, readCliShimTarget, renderCliShim } from "./desktopCliShim.ts";
import * as HostProcess from "./HostProcess.ts";

export const escapeDesktopEntryString = (value: string): string =>
  value
    .replaceAll("\\", "\\\\")
    .replaceAll("\n", "\\n")
    .replaceAll("\r", "\\r")
    .replaceAll("\t", "\\t");

// Exec values undergo general unescaping then Exec unquoting; escape in reverse order.
export function escapeDesktopEntryExecArgument(value: string): string {
  const quoted = value
    .replaceAll("\\", () => "\\\\")
    .replaceAll("`", () => "\\`")
    .replaceAll("$", () => "\\$")
    .replaceAll('"', () => '\\"')
    .replaceAll("%", () => "%%");
  return escapeDesktopEntryString(`"${quoted}"`);
}

export const appImagePath = Effect.gen(function* () {
  const path = yield* Path.Path;
  return path.join(yield* HostProcess.HomeDirectory, "Applications", "T3-Code.AppImage");
});

export class AppImageSetupError extends Schema.TaggedError<AppImageSetupError>()(
  "AppImageSetupError",
  { reason: Schema.String, cause: Schema.optional(Schema.Defect()) },
) {
  override get message() {
    return this.reason;
  }
}

const restriction = "/proc/sys/kernel/apparmor_restrict_unprivileged_userns";
const loadProfile = `set -eu
PATH=/usr/sbin:/usr/bin:/sbin:/bin
profile=/etc/apparmor.d/"$1"
tmp=$(mktemp /etc/apparmor.d/.t3code-XXXXXX)
trap 'rm -f "$tmp"' EXIT
trap 'exit 1' INT TERM HUP
printf '%s\\n' "$2" > "$tmp"
chmod 644 "$tmp"
apparmor_parser -r "$tmp"
if [ "$3" = remove-deb ] && ! /usr/bin/dpkg -r t3code; then
  if [ -f "$profile" ]; then apparmor_parser -r "$profile" || true; else apparmor_parser -R "$tmp" || true; fi
  exit 1
fi
mv -f "$tmp" "$profile"`;

const removeProfile = `set -eu
PATH=/usr/sbin:/usr/bin:/sbin:/bin
profile=/etc/apparmor.d/"$1"
[ -f "$profile" ] || exit 0
# It may not be loaded. Only one that stays loaded is a failure.
if ! apparmor_parser -R "$profile" && grep -qF "$1 (" /sys/kernel/security/apparmor/profiles; then exit 1; fi
rm -f "$profile"`;

const isRestricted = Effect.fn("linuxAppImage.isRestricted")(function* () {
  const fs = yield* FileSystem.FileSystem;
  return yield* fs.readFileString(restriction).pipe(
    Effect.map((value) => value.trim() === "1"),
    Effect.orElseSucceed(() => false),
  );
});

/** The AppArmor profile that lets this AppImage use Chromium's sandbox. */
const appImageProfile = Effect.fn("linuxAppImage.profile")(function* (image: string) {
  const fs = yield* FileSystem.FileSystem;
  const resolved = yield* fs.realPath(image);
  // AppArmor expands patterns even in quoted attachment paths.
  if (
    !/^\/[^\0-\x1f\x7f*?[\]{}^\\"]+\.AppImage$/iu.test(resolved) ||
    (yield* fs.stat(resolved)).type !== "File"
  ) {
    return yield* new AppImageSetupError({
      reason: "This AppImage path cannot be used in an AppArmor profile.",
    });
  }
  const name = `t3code-appimage-${yield* HostProcess.UserId}`;
  return {
    name,
    text: `abi <abi/4.0>,
include <tunables/global>
profile "${name}" "${resolved}" flags=(unconfined) {
  userns,
}
`,
  };
});

/**
 * Whether the system lets this AppImage use the sandbox. Null where nothing blocks it, or where no
 * profile can name this file.
 */
export const appImageSandbox = Effect.fn("linuxAppImage.sandbox")(function* (image: string) {
  const fs = yield* FileSystem.FileSystem;
  const read = (file: string) =>
    fs.readFileString(file).pipe(
      Effect.map((text) => text.trim()),
      Effect.catchReason("PlatformError", "NotFound", () => Effect.succeed("")),
      Effect.orElseSucceed(() => null),
    );
  const blocked = yield* read(restriction);
  if (blocked === null) return "unknown";
  if (blocked !== "1") return null;
  const profile = yield* appImageProfile(image).pipe(Effect.orElseSucceed(() => null));
  if (profile === null) return null;
  const text = yield* read(`/etc/apparmor.d/${profile.name}`);
  return text === null ? "unknown" : text === profile.text.trim();
});

/** What `pkexec` runs to allow this AppImage the sandbox, or to take that back. */
export const appImageSandboxCommand = Effect.fn("linuxAppImage.sandboxCommand")(function* (
  image: string,
  allow: boolean,
) {
  const { name, text } = yield* appImageProfile(image);
  return allow
    ? ["/bin/sh", "-ec", loadProfile, "t3", name, text, "keep-deb"]
    : ["/bin/sh", "-ec", removeProfile, "t3", name];
});

export const setupAppImage = Effect.fn("linuxAppImage.setup")(function* (
  image: string,
  action: "setup" | "sudo" | "pkexec",
) {
  const restricted = yield* isRestricted();
  if (!restricted && action === "setup") return false;
  const args: string[] = [];
  if (restricted) {
    const { name, text: profile } = yield* appImageProfile(image);
    args.push(
      "/bin/sh",
      "-ec",
      loadProfile,
      "t3",
      name,
      profile,
      action === "setup" ? "keep-deb" : "remove-deb",
    );
  } else {
    args.push("/usr/bin/dpkg", "-r", "t3code");
  }
  if (action === "pkexec") args.unshift("--disable-internal-agent");
  if (action !== "pkexec" && !(process.stdin.isTTY && process.stdout.isTTY)) args.unshift("-n");
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
  const code = yield* spawner.exitCode(
    ChildProcess.make(action === "pkexec" ? "/usr/bin/pkexec" : "sudo", args, {
      detached: false,
      stdin: action === "pkexec" ? "ignore" : "inherit",
      stdout: "inherit",
      stderr: "inherit",
    }),
  );
  if (code !== 0) {
    return yield* new AppImageSetupError({
      reason: "AppImage setup was cancelled or failed. Try again and approve the password prompt.",
    });
  }
  return true;
});

const publish = Effect.fn("linuxAppImage.publish")(function* (
  target: string,
  source: string | Uint8Array,
  mode: number,
) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const directory = path.dirname(target);
  yield* fs.makeDirectory(directory, { recursive: true });
  const staging = yield* fs.makeTempDirectoryScoped({ directory, prefix: ".t3code-" });
  const next = path.join(staging, "next");
  const previous = path.join(staging, "previous");
  if (typeof source === "string") yield* fs.copyFile(source, next);
  else yield* fs.writeFile(next, source);
  yield* fs.chmod(next, mode);
  const existed = yield* fs.link(target, previous).pipe(
    Effect.as(true),
    Effect.catchIf(
      (error) => error.reason._tag === "NotFound",
      () => Effect.succeed(false),
    ),
  );
  yield* Effect.acquireRelease(fs.rename(next, target), (_, exit) =>
    Exit.isSuccess(exit)
      ? Effect.void
      : (existed ? fs.rename(previous, target) : fs.remove(target, { force: true })).pipe(
          Effect.ignore,
        ),
  );
});

export const switchToAppImage = Effect.fn("linuxAppImage.switch")(
  function* (source: string | Uint8Array, action: "sudo" | "pkexec", baseDir?: string) {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const image = yield* appImagePath;
    const home = yield* HostProcess.HomeDirectory;
    const data =
      (yield* HostProcess.Environment).XDG_DATA_HOME?.trim() || path.join(home, ".local", "share");
    const icon = path.join(data, "icons", "t3code-appimage.png");
    const entry = yield* fs.readFileString("/usr/share/applications/t3code.desktop");
    const launcher = entry
      .replace(/^Exec=.*$/mu, () => `Exec=${escapeDesktopEntryExecArgument(image)} %U`)
      .replace(/^Icon=.*$/mu, () => `Icon=${escapeDesktopEntryString(icon)}`);
    yield* publish(image, source, 0o755);
    yield* publish(icon, "/usr/share/icons/hicolor/256x256/apps/t3code.png", 0o644);
    yield* publish(
      path.join(data, "applications", "t3code.desktop"),
      new TextEncoder().encode(launcher),
      0o644,
    );
    if (baseDir !== undefined) {
      const shimPath = path.join(baseDir, "bin", "t3");
      const shim = yield* fs.readFileString(shimPath).pipe(Effect.orElseSucceed(() => ""));
      if (readCliShimTarget(shim)?.kind === "direct") {
        const updated = renderCliShim({
          target: { kind: "appimage", appImage: image, executableName: "t3code" },
          t3Home: baseDir,
          shimPath,
          runtime: readCliShimRuntime(shim),
        });
        yield* publish(shimPath, new TextEncoder().encode(updated), 0o755);
      }
    }
    yield* setupAppImage(image, action);
    return image;
  },
  Effect.scoped,
  Effect.uninterruptible,
);
