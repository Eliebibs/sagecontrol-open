/**
 * Skill pills above the composer. Arm one and the next message carries its
 * instruction; the send uses it up. To add your own, append an entry here: the
 * instruction is sent as written, so it must make sense in any repo.
 */
export type SkillSection = 'tools' | 'work';

export type FavoriteSkill = {
    key: string;
    label: string;
    section: SkillSection;
    instruction: string;
};

export const FAVORITE_SKILLS: readonly FavoriteSkill[] = [
    {
        key: 'sageLoop',
        section: 'tools',
        label: 'loop',
        instruction:
            'sageLoop: for recurring, scheduled or poll-until-done work, create a managed loop with your `loop_create` MCP tool. Give it a short name, a hard maxFires cap and a self-contained prompt. Cancel it with `loop_cancel` when the work is done.',
    },
    {
        key: 'notify',
        section: 'tools',
        label: 'notify',
        instruction:
            'notify: when you finish significant work or hit something urgent, send one short push with your `notify` MCP tool ({title, body}). Use it sparingly; it interrupts a person.',
    },
    {
        key: 'sageMD',
        section: 'tools',
        label: 'doc',
        instruction:
            'sageMD: when you write something worth reading together, open it on the user\'s screen with your `doc_open` MCP tool, and keep editing the same file with `doc_write`.',
    },
    {
        key: 'sageAlert',
        section: 'tools',
        label: 'alert',
        instruction:
            'sageAlert: when you finish meaningful work or become blocked on the user, call your `raise_alert` MCP tool ({title, severity: info|warning|critical}) with a one-line title of at most 60 characters.',
    },
    {
        key: 'mocks',
        section: 'work',
        label: 'mocks',
        instruction:
            'mocks: before building this, sketch it as several genuinely different HTML directions (different hierarchy, navigation or density, not one layout in different colours), then wait for the user to choose.',
    },
    {
        key: 'rootCause',
        section: 'work',
        label: 'root cause',
        instruction:
            'rootCause: do not patch the symptom. Find the root cause, fix it at the right level, and prefer a change that removes code over one that adds it.',
    },
] as const;

const VALID_KEYS = new Set(FAVORITE_SKILLS.map((s) => s.key));

export function activeSkills(enabledKeys: readonly string[]): FavoriteSkill[] {
    return FAVORITE_SKILLS.filter((s) => enabledKeys.includes(s.key));
}

export function isValidSkillKey(key: string): boolean {
    return VALID_KEYS.has(key);
}

export function composeMessageWithSkills(message: string, enabledKeys: readonly string[]): string {
    const active = activeSkills(enabledKeys);
    if (active.length === 0) {
        return message;
    }
    const bullets = active.map((s) => `- ${s.instruction}`).join('\n');
    const block = `[Apply these skills to this task:\n${bullets}]`;
    return message.length > 0 ? `${message}\n\n${block}` : block;
}

type SkillPillStore = {
    getState(): {
        localSettings: { sessionSkillPills?: Record<string, string[]> };
        applyLocalSettings(s: { sessionSkillPills: Record<string, string[]> }): void;
    };
};

export function consumeSessionSkills(sessionId: string, store?: SkillPillStore): string[] {
    const s: SkillPillStore = store ?? require('@/sync/storage').storage;
    const cur = s.getState().localSettings.sessionSkillPills ?? {};
    const armed = cur[sessionId] ?? [];
    if (armed.length > 0) {
        s.getState().applyLocalSettings({
            sessionSkillPills: { ...cur, [sessionId]: [] },
        });
    }
    return armed;
}
