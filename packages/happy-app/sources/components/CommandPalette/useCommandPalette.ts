import { useState, useCallback, useMemo, useRef } from 'react';
import type { TextInput } from 'react-native';
import { t } from '@/text';
import { Command, CommandSection } from './types';
import { buildSections } from './rank';

const RECENT_LIMIT = 5;
let recentCommandIds: string[] = [];

export function getRecentCommandIds(): readonly string[] {
    return recentCommandIds;
}

export function rememberCommand(id: string): void {
    recentCommandIds = [id, ...recentCommandIds.filter((r) => r !== id)].slice(0, RECENT_LIMIT);
}

export function resetRecentCommands(): void {
    recentCommandIds = [];
}

export const NEEDS_YOU_GROUP_KEY = 'commandBar.groups.needsYou';

export function useCommandPalette(commands: Command[], onClose: () => void) {
    const [searchQuery, setSearchQuery] = useState('');
    const [selectedIndex, setSelectedIndex] = useState(0);
    const inputRef = useRef<TextInput>(null);

    const sections = useMemo((): CommandSection[] => buildSections({
        commands,
        query: searchQuery,
        recentIds: recentCommandIds,
        recentLabel: t('commandBar.groups.recent'),
        needsYouGroup: t(NEEDS_YOU_GROUP_KEY),
    }), [commands, searchQuery]);

    const allCommands = useMemo(() => sections.flatMap((section) => section.commands), [sections]);

    const handleSelectCommand = useCallback((command: Command) => {
        rememberCommand(command.id);
        onClose();
        void command.action();
    }, [onClose]);

    const handleKeyPress = useCallback((key: string) => {
        switch (key) {
            case 'Escape':
                onClose();
                break;
            case 'ArrowDown':
                setSelectedIndex((prev) => Math.max(0, Math.min(prev + 1, allCommands.length - 1)));
                break;
            case 'ArrowUp':
                setSelectedIndex((prev) => Math.max(prev - 1, 0));
                break;
            case 'Enter':
                if (allCommands[selectedIndex]) handleSelectCommand(allCommands[selectedIndex]);
                break;
        }
    }, [onClose, allCommands, selectedIndex, handleSelectCommand]);

    const handleSearchChange = useCallback((text: string) => {
        setSearchQuery(text);
        setSelectedIndex(0);
    }, []);

    return {
        searchQuery,
        selectedIndex,
        sections,
        allCommands,
        inputRef,
        handleSearchChange,
        handleSelectCommand,
        handleKeyPress,
        setSelectedIndex,
    };
}
