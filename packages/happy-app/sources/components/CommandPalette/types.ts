import type { OrbitIconName } from '@/orbit/icons';
import type { StatusState } from '@/orbit/status';

export type CommandLeading =
    | { kind: 'status'; state: StatusState }
    | { kind: 'icon'; icon: OrbitIconName };

export interface Command {
    id: string;
    title: string;
    subtitle?: string;
    group: string;
    leading?: CommandLeading;
    kbd?: string;
    keywords?: string;
    minQuery?: number;
    action: () => void | Promise<void>;
}

export interface CommandSection {
    id: string;
    title: string;
    commands: Command[];
}

export type CommandCategory = CommandSection;
