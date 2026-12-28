import type { ServerSettings } from "@t3tools/contracts/settings";
import type { ClientSettings } from "@t3tools/contracts/settings";

/**
 * How a setting travels between machines; the type check fails on a new one until it is sorted.
 * When in doubt between `shared` and `power`, it is `power`.
 */
export type Travel =
  /** Applies everywhere, and any of the user's machines may pass it on. */
  | "shared"
  /**
   * Applies everywhere too, but decides what runs, what agents may do or read, or what is deleted.
   * It travels only from the app it was chosen in, or along a link that has full access already.
   */
  | "power"
  /** Sign-ins, network access, folders, hardware, a machine's name, and lists with own rules. */
  | "here";

export const SERVER_SETTING_TRAVEL = {
  // Projects may have their own value.
  worktreeCleanup: "power",
  defaultModelSelection: "shared",
  defaultRuntimeMode: "power",
  defaultThreadEnvMode: "shared",
  newWorktreesStartFromOrigin: "shared",
  worktreeSubmodules: "shared",
  defaultAutoPull: "power",
  defaultProjectScripts: "power",
  enableAgentBrowserAccess: "power",
  enableAgentDeviceAccess: "power",
  textGenerationModelSelection: "shared",
  threadTitleInstructions: "power",
  sourceControlWriterModelSelection: "shared",
  reviewGuideModelSelection: "shared",
  reviewGuideInstructions: "power",
  sourceControlWritingStyle: "power",
  removeAgentCreditsOnMerge: "shared",
  branchNamingMode: "shared",
  branchNamePrefix: "shared",
  branchNameInstructions: "power",
  pullRequestMergeMethod: "shared",
  // Settling runs a project's script, and then its worktree may be deleted.
  sidebarAutoSettleOnMerge: "power",
  sidebarAutoSettleAfterDays: "power",
  sidebarAutoSettleKeepPullRequests: "power",
  continueThreadsAfterServerUpdate: "power",
  responseStreamingMode: "shared",
  pseudocodeEnabled: "shared",
  speechProjectCustomWords: "shared",

  fallbackModelSelection: "shared",
  holdAgentMessages: "shared",
  laterMessageHoldMinutes: "shared",
  subagentResultHoldMinutes: "shared",
  remindUnaskedQuestions: "shared",
  promptSuggestionsEnabled: "shared",
  snoozePresets: "shared",
  snoozeLimitedThreads: "shared",
  autoResumeLimitedThreads: "power",
  batchQueuedAgentMessages: "shared",
  // Before the two intervals, because setting it resets them.
  backgroundActivityProfile: "shared",
  automaticGitFetchInterval: "shared",
  providerHealthRefreshInterval: "shared",
  keepAwakeWhileAgentsWork: "shared",
  enableDeviceSupport: "power",
  workflowsEnabled: "power",
  workflowSkippedRunsKept: "power",
  ghqCloneLayout: "shared",
  fastWorktreeCheckout: "shared",
  reviewGuidesEnabled: "power",
  "storageCleanup.browserArtifactsAfterDays": "power",
  "storageCleanup.logsAfterDays": "power",
  speechPostProcessingModelSelection: "shared",
  deleteOldToolCalls: "power",
  threadGroupsEnabled: "power",
  backgroundCompactionEnabled: "shared",
  agentFeedback: "power",
  enableProviderUpdateChecks: "shared",
  autoUpdateProviders: "power",
  keybindingPreset: "shared",
  // A key can start a project's script. Kept by operating system.
  keybindingProfiles: "power",

  // Bookkeeping, and older names of settings above.
  everywhere: "here",
  joinedEverywhereNew: "here",
  ownMachines: "here",
  // Extension adapter: the Labs gate of older servers, as in the settings.
  linkedEnvironmentsEnabled: "here",
  sharedDeviceSettings: "here",
  projectSettingsOverrides: "here",
  projectSettingsFolded: "here",
  projectAgentBrowserAccessOverrides: "here",
  projectAutoPullOverrides: "here",
  projectScriptOverrides: "here",
  providerDisplayNamesMigrated: "here",
  backgroundActivity: "here",
  // Its worktree rules are `worktreeCleanup`, the rest is named above.
  storageCleanup: "here",
  deviceOnboardingCompleted: "here",
  githubStarPromptDismissed: "here",
  defaultTheme: "here",
  defaultThemeSetAt: "here",
  defaultAppearance: "here",
  defaultAppearanceSetAt: "here",
  defaultSidebarRowLayout: "here",
  defaultSidebarRowLayoutSetAt: "here",
  // Folders, network access and this machine's own identity.
  worktreesDirectory: "here",
  previousWorktreesDirectories: "here",
  addProjectBaseDirectory: "here",
  environmentIcon: "here",
  environmentName: "here",
  requireConnectDeviceApproval: "here",
  enablePreviewTunnel: "here",
  allowLinkedAgents: "here",
  guestSharingEnabled: "here",
  observability: "here",
  // Consent. Each app passes its own choice on by the rules in `telemetryFleet.logic.ts`.
  telemetryTier: "here",
  telemetryTierUpdatedAt: "here",
  // Sign-ins, secrets and programs.
  cloudSpeechCredentials: "here",
  providerInstances: "here",
  sourceControlHosts: "here",
  offeredSourceControlProviders: "here",
  usageLimitSources: "here",
  textGenerators: "here",
  secretProviders: "here",
  mcpServers: "here",
  eagerMcpServers: "here",
  codexMcpToolApprovals: "here",
  dismissedMcpSignIns: "here",
  disabledAgentMcpServers: "here",
  deviceHosts: "here",
  easDeviceHosts: "here",
  simlockDeviceHosts: "here",
  // What this machine's hardware can do.
  speechModelId: "here",
  speechAcceleration: "here",
  speechModelUnloadTimeout: "here",
  // Accounts, models and skills have their own rules.
  favorites: "here",
  providerModelPreferences: "here",
  disabledSkills: "here",
  compactIdleThreads: "here",
  idleCompaction: "here",
  // No row in Settings.
  hiddenThreadTags: "here",
  hideTaggedThreads: "here",
  usageHistoryRetentionDays: "here",
  usagePriceOverrides: "here",
  usageModelAliases: "here",
  usageModelFilter: "here",
} as const satisfies Record<
  | keyof ServerSettings
  | "storageCleanup.browserArtifactsAfterDays"
  | "storageCleanup.logsAfterDays",
  Travel
>;

export const CLIENT_SETTING_TRAVEL = {
  notificationMode: "shared",
  notifyNeedsYouAlert: "shared",
  notifyNeedsYouSound: "shared",
  notifyNeedsYouVolume: "shared",
  notifyFinishedAlert: "shared",
  notifyFinishedSound: "shared",
  notifyFinishedVolume: "shared",
  notifySoundsEvenLoudness: "shared",
  inAppNotificationsEnabled: "shared",
  hostRequestNotificationsEnabled: "shared",
  terminalTextColors: "shared",
  terminalPalette: "shared",
  diffColorScheme: "shared",
  layoutMode: "shared",
  chatWidth: "shared",
  chatColumns: "shared",
  chatColumnsFit: "shared",
  chatColumnsWhenNarrow: "shared",
  chatColumnsButtonScope: "shared",
  projectColorMode: "shared",
  chatLineWidth: "shared",
  chatMinLineWidth: "shared",
  htmlPreviewWidth: "shared",
  usageLimitsShowUsed: "shared",
  effortDisplay: "shared",
  appearanceContrast: "shared",
  panelAnimationDurationMs: "shared",
  browserDefaultViewport: "shared",
  browserDefaultZoomFactor: "shared",
  browserDefaultAppearance: "shared",
  browserRecordingFrameRate: "shared",
  browserRecordingShowKeyPresses: "power",
  browserRecordingShowMousePresses: "shared",
  browserLinkTarget: "shared",
  // What is typed into the address bar goes there.
  browserSearchEngine: "power",
  browserCustomSearchUrl: "power",
  browserAutoShowFloatingPreview: "shared",
  confirmQuit: "shared",
  closeTabOnSettle: "shared",
  closeTabOnSnooze: "shared",
  confirmThreadArchive: "shared",
  confirmTerminalClose: "shared",
  confirmThreadDelete: "shared",
  confirmThreadUnpin: "shared",
  diffFilesCollapsed: "shared",
  diffIgnoreWhitespace: "shared",
  diffLayout: "shared",
  environmentIdentificationMode: "shared",
  glassOpacity: "shared",
  fontSizeInterface: "shared",
  fontSizeInterfaceChosen: "shared",
  fontSizePrompt: "shared",
  fontSizePromptChosen: "shared",
  fontSizeCode: "shared",
  fontSizeTerminal: "shared",
  fontSizeChat: "shared",
  fontSizeFiles: "shared",
  fontFamilyChat: "shared",
  fontFamilyFiles: "shared",
  fontFamilyPseudocode: "shared",
  fontSizePseudocode: "shared",
  fontFamilyCode: "shared",
  fontFamilyComposer: "shared",
  fontFamilySans: "shared",
  fontFamilyTerminal: "shared",
  fontSmoothing: "shared",
  persistComposerContextStrip: "shared",
  sharedPanelWidth: "shared",
  pullRequestLinksOpenInApp: "shared",
  composerRichTextEnabled: "shared",
  composerFormattingButtons: "shared",
  composerListAssist: "shared",
  composerDescribePictures: "shared",
  questionOpensAs: "shared",
  composerCutTakesPictures: "shared",
  composerCutTakesNamedPictures: "shared",
  composerCutTakesUnnamedPictures: "shared",
  stopNeedsSecondClick: "shared",
  sendShortcut: "shared",
  followUpBehavior: "shared",
  sideThreadOpenTarget: "shared",
  proactivePanelsEnabled: "shared",
  showSkillsInSlashMenu: "shared",
  boringSidebarEnabled: "shared",
  boringSidebarMultilineRows: "shared",
  threadPopoutWindowsEnabled: "shared",
  toolCallVisibility: "shared",
  openThreadsAtLastUserMessage: "shared",
  screenReaderAnnouncements: "shared",
  screenReaderWindowTitle: "shared",
  threadDetailsUsageEnabled: "shared",
  threadDetailsItems: "shared",
  threadDetailsOrder: "shared",
  sidebarWorkingShelfEnabled: "shared",
  sidebarThreadGroupTint: "shared",
  sidebarProjectGroupingMode: "shared",
  sidebarProjectSortOrder: "shared",
  sidebarThreadSortOrder: "shared",
  timestampFormat: "shared",
  voiceShortcutMode: "shared",
  speechLanguage: "shared",
  speechTranslateToEnglish: "shared",
  speechCustomWords: "shared",
  speechSilenceFiltering: "shared",
  speechStreaming: "shared",
  speechRemoveFillerWords: "shared",
  // Instructions for a model, and what a picture of another window takes along.
  speechPostProcessingPrompt: "power",
  speechCorrectionWord: "shared",
  snapShotIncludeAccessibility: "power",
  snapShotPlaySound: "shared",
  snapShotSound: "shared",
  snapShotFlash: "shared",
  snapShotAnimations: "shared",
  wordWrap: "shared",
  titleBarSearch: "shared",
  // Hides emails and keys on screen.
  broadcastMode: "power",
  mathRenderingEnabled: "shared",
  // Kept in the app's storage, not in its settings file.
  theme: "shared",
  appearanceMode: "shared",
  hiddenNavigationEntries: "shared",
  typographyAdvanced: "shared",
  resizeImageAttachments: "shared",
  // Consent to send recordings or their text away.
  voiceRawAudio: "power",
  voiceCleanup: "power",
  closeWindowBehavior: "shared",

  appearanceDefaultsVersion: "here",
  onboardingCompletedAt: "here",
  githubStarPromptDismissed: "here",
  labsWarningAccepted: "here",
  language: "here",
  telemetryTier: "here",
  telemetryTierUpdatedAt: "here",
  // `closeWindowBehavior` carries it, as "tray".
  keepRunningInTray: "here",
  trayIconMark: "shared",
  // T3 Code's own layout only, or replaced by an alert of its own.
  fileLinkOpenTarget: "here",
  notificationsOnlyWhenNeeded: "here",
  favorites: "here",
  providerModelPreferences: "here",
  voiceMicrophone: "here",
  voiceMicrophones: "here",
  readAloud: "here",
  // A profile's id exists in one app only.
  browserProfiles: "here",
  browserDefaultProfileId: "here",
  snapShotEnabled: "here",
  snapShotShortcut: "here",
  autoAddLinkedEnvironments: "here",
  loadBalancingEnabled: "here",
  loadBalancingWeights: "here",
  pullRequestMergeMethodOverrides: "here",
  sidebarProjectGroupingOverrides: "here",
  // Agents set this one for T3's own layout, with a date of its own.
  sidebarRowLayout: "here",
  sidebarRowLayoutSetAt: "here",
} as const satisfies Record<
  | keyof ClientSettings
  | "theme"
  | "appearanceMode"
  | "hiddenNavigationEntries"
  | "typographyAdvanced"
  | "resizeImageAttachments"
  | "voiceRawAudio"
  | "voiceCleanup"
  | "closeWindowBehavior",
  Travel
>;

/** What each account has of its own, by its id. Models added by name stay: they carry options. */
export const ACCOUNT_SETTING_TRAVEL = {
  accountHiddenModels: "shared",
  accountStarredModels: "shared",
  accountModelOrder: "shared",
  accountIdleCompaction: "shared",
} as const satisfies Readonly<Record<string, Travel>>;

export const settingsThatTravel = (table: Readonly<Record<string, Travel>>): readonly string[] =>
  Object.keys(table).filter((key) => table[key] !== "here");
