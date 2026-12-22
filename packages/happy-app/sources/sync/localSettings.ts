import * as z from 'zod';

//
// Schema
//

export const LocalSettingsSchema = z.object({
    // Developer settings (device-specific)
    debugMode: z.boolean().describe('Enable debug logging'),
    devModeEnabled: z.boolean().describe('Enable developer menu in settings'),
    voiceUpsellOverride: z.enum(['control', 'show-paywall-before-first-voice-chat', 'voice-onboarding-and-upsell']).nullable().describe('Developer-only local override for the voice-upsell PostHog flag'),
    commandPaletteEnabled: z.boolean().describe('Enable CMD+K command palette (web only)'),
    commandPaletteDefaultMigrated: z.boolean().describe('Internal: the ⌘K default flip has been applied once'),
    browserSearchEngine: z.enum(['google', 'duckduckgo', 'bing']).describe('Search engine for the browser pane address bar'),
    browserSearchEngineDefaultMigrated: z.boolean().describe('Internal: the browser search default has been restored to Google once'),
    themePreference: z.enum(['light', 'dark', 'adaptive', 'schedule']).describe('Theme preference: light, dark, adaptive (follows system), or schedule (dark 18:30–08:10 local)'),
    markdownCopyV2: z.boolean().describe('Replace native paragraph selection with long-press modal for full markdown copy'),
    consoleLoggingEnabled: z.boolean().describe('Enable console output in production builds'),
    verboseLogging: z.boolean().describe('Log all network requests and responses'),
    zenMode: z.boolean().describe('Hide all sidebars and non-essential UI for focused work'),
    sidebarCollapsed: z.boolean().describe('Collapse the left sidebar (⌘B)'),
    inspectorOpen: z.boolean().describe('Show the Inspector panel (⌘I)'),
    inspectorPanel: z.string().describe('Selected Inspector segment'),
    // Right file sidebar: which panels the user has opened and which is active.
    // Persisted so the layout survives reloads and long absences.
    sidebarPanelsOpen: z.array(z.enum(['changes', 'allFiles', 'sideChat', 'wiki'])).describe('Open right-sidebar panels, in tab order'),
    sidebarPanelActive: z.enum(['changes', 'allFiles', 'sideChat', 'wiki']).nullable().describe('Currently active right-sidebar panel (null shows the picker)'),
    // CLI version acknowledgments - keyed by machineId
    acknowledgedCliVersions: z.record(z.string(), z.string()).describe('Acknowledged CLI versions per machine'),
    sessionSkillPills: z.record(z.string(), z.array(z.string())).describe('Armed favorite-skill pill keys per session'),
    sessionDocChips: z.record(z.string(), z.array(z.object({
        id: z.string(),
        title: z.string(),
    }))).describe('Documents an agent surfaced, per session (newest first)'),
    sessionDismissedAlerts: z.record(z.string(), z.array(z.string())).describe('Dismissed agent-alert ids per session'),
    inboxSnoozedRequestIds: z.array(z.string()).describe('Permission request ids hidden from the phone inbox'),
    savedProjects: z.array(z.object({
        name: z.string(),
        path: z.string(),
    })).describe('Pinned project directories for the new-session picker'),
});

//
// NOTE: Local settings are device-specific and should NOT be synced.
// These are preferences that make sense to be different on each device.
//

const LocalSettingsSchemaPartial = LocalSettingsSchema.passthrough().partial();

export type LocalSettings = z.infer<typeof LocalSettingsSchema>;

//
// Defaults
//

export const localSettingsDefaults: LocalSettings = {
    debugMode: false,
    devModeEnabled: false,
    voiceUpsellOverride: null,
    commandPaletteEnabled: true,
    commandPaletteDefaultMigrated: false,
    browserSearchEngine: 'google',
    browserSearchEngineDefaultMigrated: false,
    themePreference: 'adaptive',
    markdownCopyV2: false,
    consoleLoggingEnabled: false,
    verboseLogging: false,
    zenMode: false,
    sidebarCollapsed: false,
    inspectorOpen: false,
    inspectorPanel: 'changes',
    sidebarPanelsOpen: [],
    sidebarPanelActive: null,
    acknowledgedCliVersions: {},
    sessionSkillPills: {},
    sessionDocChips: {},
    sessionDismissedAlerts: {},
    inboxSnoozedRequestIds: [],
    savedProjects: [],
};
Object.freeze(localSettingsDefaults);

//
// Parsing
//

export function localSettingsParse(settings: unknown): LocalSettings {
    const parsed = LocalSettingsSchemaPartial.safeParse(settings);
    if (!parsed.success) {
        return { ...localSettingsDefaults };
    }
    return { ...localSettingsDefaults, ...migrateBrowserSearchDefault(migrateCommandPaletteDefault(parsed.data)) };
}

function migrateCommandPaletteDefault(
    stored: Partial<LocalSettings>,
): Partial<LocalSettings> {
    if (stored.commandPaletteDefaultMigrated) return stored;
    const { commandPaletteEnabled: _dropped, ...rest } = stored;
    return { ...rest, commandPaletteDefaultMigrated: true };
}

function migrateBrowserSearchDefault(
    stored: Partial<LocalSettings>,
): Partial<LocalSettings> {
    if (stored.browserSearchEngineDefaultMigrated) return stored;
    const { browserSearchEngine: _dropped, ...rest } = stored;
    return { ...rest, browserSearchEngineDefaultMigrated: true };
}

//
// Applying changes
//

export function applyLocalSettings(settings: LocalSettings, delta: Partial<LocalSettings>): LocalSettings {
    return { ...localSettingsDefaults, ...settings, ...delta };
}
