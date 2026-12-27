import * as Schema from "effect/Schema";

/**
 * What the page added here, so that turning a row off takes back only that. `linger` lets the
 * user's programs on Linux go on after they signed out.
 */
export const ComputerSetupPartSchema = Schema.Literals(["linger", "service", "sandbox"]);
export type ComputerSetupPart = typeof ComputerSetupPartSchema.Type;

/** On or off, or `unknown` where the system did not say. Null where the row makes no sense. */
const RowState = Schema.NullOr(Schema.Union([Schema.Boolean, Schema.Literal("unknown")]));

/** What this computer has of what T3 Code can use. */
export const DesktopComputerSetupSchema = Schema.Struct({
  system: Schema.Literals(["windows", "linux", "mac"]),
  /** Such as "Windows 11" or "Ubuntu". */
  systemName: Schema.String,
  /** Whether this computer can ask for the administrator password in a window. */
  canAsk: Schema.Boolean,
  /** Whether T3 Code starts when the user signs in. Null in a copy that is not installed. */
  signIn: RowState,
  /** Whether the desktop shows tray icons; without them it starts with its window. */
  hasTray: Schema.Boolean,
  /** Whether T3 Code goes on without its window, on Linux also after the user signed out. */
  background: RowState,
  /** What the page added; the rest was there before. */
  added: Schema.Array(ComputerSetupPartSchema),
  /** Whether the background service is there and starts by itself. */
  service: RowState,
  /** The server the app uses now: its own, the background service, or another one of this user. */
  server: Schema.Literals(["app", "service", "other"]),
  /** Whether the service, once it runs, lets the network in. Null: as the app does now. */
  serviceNetwork: Schema.NullOr(Schema.Boolean),
  /**
   * T3 Code's rule in Windows' firewall. `overruled` and `public`: it is there and lets nobody in,
   * as another rule or a policy wins, or as Windows does not call the network private. `for-…`: it
   * is for a program that is not the one running now. `before`: Windows lets T3 Code through
   * without it.
   */
  firewall: Schema.NullOr(
    Schema.Literals([
      "off",
      "on",
      "overruled",
      "public",
      "for-app",
      "for-service",
      "for-other",
      "before",
      "unknown",
    ]),
  ),
  /** `not-yet`: the browser comes at its first use, and only then shows what it lacks. */
  agentBrowser: Schema.NullOr(
    Schema.Union([Schema.Boolean, Schema.Literals(["not-yet", "unknown"])]),
  ),
  sandbox: RowState,
});
export type DesktopComputerSetup = typeof DesktopComputerSetupSchema.Type;

export const DesktopComputerSetupChangeSchema = Schema.Union([
  Schema.Struct({ step: Schema.Literals(["gvfs", "agent-browser"]) }),
  Schema.Struct({
    step: Schema.Literals(["signIn", "background", "firewall", "sandbox"]),
    on: Schema.Boolean,
  }),
]);
export type DesktopComputerSetupChange = typeof DesktopComputerSetupChangeSchema.Type;

/** `cancelled`: the administrator prompt was closed, so nothing changed. */
export const DesktopComputerSetupResultSchema = Schema.Struct({
  outcome: Schema.Literals([
    "done",
    "cancelled",
    "not-allowed",
    "install-failed",
    /** The service did not install, and lingering could not be turned off again. */
    "linger-left-on",
    /** Every step went well, but the system did not say what is there now. */
    "unchecked",
    "failed",
  ]),
  setup: DesktopComputerSetupSchema,
});
export type DesktopComputerSetupResult = typeof DesktopComputerSetupResultSchema.Type;
