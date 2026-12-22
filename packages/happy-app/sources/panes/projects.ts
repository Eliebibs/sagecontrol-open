/** `EXPO_PUBLIC_VOICE_PROJECTS="web=/Users/me/web,api=/Users/me/api"`: the projects voice can start an agent in. */
export function projectsFromEnv(value: string | undefined): Record<string, { path: string; aliases: string[] }> {
    const projects: Record<string, { path: string; aliases: string[] }> = {};
    for (const entry of (value ?? '').split(',')) {
        const at = entry.indexOf('=');
        const name = entry.slice(0, at).trim().toLowerCase();
        const path = entry.slice(at + 1).trim();
        if (at > 0 && name && path) projects[name] = { path, aliases: [name] };
    }
    return projects;
}

export const PROJECTS: Record<string, { path: string; aliases: string[] }> = projectsFromEnv(process.env.EXPO_PUBLIC_VOICE_PROJECTS);
