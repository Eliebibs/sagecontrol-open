import { encodeBase64 } from '@/encryption/base64';
import { encodeUTF8 } from '@/encryption/text';
import { machineBash } from '@/sync/ops';
import { BOARD_FILE, CHARTER_FILE, WORKSPACES_DIR, WORKSPACE_MARKER, charterOf, renderCharterFile, slugify, workspacePath, type RepoWorkspace } from './model';

export type Outcome<T = {}> = ({ ok: true } & T) | { ok: false; error: string };

const quote = (text: string) => `'${text.replace(/'/g, `'\\''`)}'`;
const put = (text: string, path: string) => `printf %s ${quote(encodeBase64(encodeUTF8(text)))} | base64 --decode > ${quote(path)}`;

async function run(machineId: string, command: string): Promise<Outcome<{ stdout: string }>> {
    const result = await machineBash(machineId, command, '/');
    return result.success ? { ok: true, stdout: result.stdout } : { ok: false, error: result.stderr.trim() || 'The machine did not answer' };
}

export async function listWorkspaces(machineId: string, repoPaths: readonly string[]): Promise<Outcome<{ workspaces: RepoWorkspace[] }>> {
    if (repoPaths.length === 0) return { ok: true, workspaces: [] };
    const command = `for r in ${repoPaths.map(quote).join(' ')}; do for f in "$r"/${WORKSPACES_DIR}/*/${CHARTER_FILE}; do `
        + `[ -f "$f" ] && [ "$(head -n 1 "$f")" = ${quote(WORKSPACE_MARKER)} ] && printf '%s\\t%s\\n' "$(dirname "$f")" "$(sed -n 's/^# Workspace: //p' "$f" | head -n 1)"; `
        + `done; done; true`;
    const result = await run(machineId, command);
    if (!result.ok) return result;
    const workspaces = result.stdout.split('\n').filter(Boolean).map((line): RepoWorkspace => {
        const [path, name] = line.split('\t');
        return { machineId, path, repoPath: path.slice(0, path.lastIndexOf(`/${WORKSPACES_DIR}/`)), name: name || path.slice(path.lastIndexOf('/') + 1) };
    });
    return { ok: true, workspaces };
}

export async function createWorkspace(machineId: string, repoPath: string, name: string, charter: string): Promise<Outcome<{ workspace: RepoWorkspace }>> {
    if (!slugify(name)) return { ok: false, error: 'Give the workspace a name with letters or numbers' };
    const workspace: RepoWorkspace = { machineId, repoPath: repoPath.replace(/\/+$/, ''), path: workspacePath(repoPath, name), name: name.trim() };
    const dir = quote(workspace.path);
    const result = await run(machineId, [
        'set -e',
        `if [ ! -d ${quote(workspace.repoPath)} ]; then echo 'That repo folder does not exist' >&2; exit 2; fi`,
        `if [ -e ${dir} ]; then echo 'A workspace with that name already exists in this repo' >&2; exit 3; fi`,
        `mkdir -p ${dir}/wiki`,
        put(renderCharterFile(workspace.name, charter), `${workspace.path}/${CHARTER_FILE}`),
        put(`# ${workspace.name}: context board\n\nNothing here yet. The first agent to learn something the others need writes it here.\n`, `${workspace.path}/${BOARD_FILE}`),
        put(`# ${workspace.name} wiki\n\nOne page per topic. Link new pages from here.\n`, `${workspace.path}/wiki/README.md`),
    ].join('\n'));
    return result.ok ? { ok: true, workspace } : result;
}

export async function readCharter(workspace: RepoWorkspace): Promise<Outcome<{ charter: string }>> {
    const result = await run(workspace.machineId, `cat ${quote(`${workspace.path}/${CHARTER_FILE}`)}`);
    return result.ok ? { ok: true, charter: charterOf(result.stdout) } : result;
}

export async function saveCharter(workspace: RepoWorkspace, charter: string): Promise<Outcome> {
    return run(workspace.machineId, put(renderCharterFile(workspace.name, charter), `${workspace.path}/${CHARTER_FILE}`));
}

export async function readBoard(workspace: RepoWorkspace): Promise<Outcome<{ board: string }>> {
    const result = await run(workspace.machineId, `cat ${quote(`${workspace.path}/${BOARD_FILE}`)} 2>/dev/null; true`);
    return result.ok ? { ok: true, board: result.stdout } : result;
}

export async function saveBoard(workspace: RepoWorkspace, board: string): Promise<Outcome> {
    return run(workspace.machineId, put(board, `${workspace.path}/${BOARD_FILE}`));
}
