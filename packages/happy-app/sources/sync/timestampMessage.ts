const EASTERN_FORMAT = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/New_York',
    weekday: 'short',
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    timeZoneName: 'short',
});

const UTC_FORMAT = new Intl.DateTimeFormat('en-US', {
    timeZone: 'UTC',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
});

export function timestampBlock(now: Date = new Date()): string {
    return `[Current date/time: ${EASTERN_FORMAT.format(now)} · ${UTC_FORMAT.format(now)} UTC]`;
}

export function stampOutgoingMessage(text: string, now: Date = new Date()): string {
    if (!text.trim()) return text;
    return `${text}\n\n${timestampBlock(now)}`;
}

export function stripTimestampBlock(text: string): string {
    return text.replace(/\n*\[Current date\/time: [^\]]*\]\s*$/, '');
}
