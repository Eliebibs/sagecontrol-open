export const DARK_START = { hour: 18, minute: 30 };
export const LIGHT_START = { hour: 8, minute: 10 };

function minutesOfDay(date: Date): number {
    return date.getHours() * 60 + date.getMinutes();
}

const DARK_START_MIN = DARK_START.hour * 60 + DARK_START.minute;
const LIGHT_START_MIN = LIGHT_START.hour * 60 + LIGHT_START.minute;

export function resolveScheduledTheme(date: Date): 'light' | 'dark' {
    const now = minutesOfDay(date);
    return now >= DARK_START_MIN || now < LIGHT_START_MIN ? 'dark' : 'light';
}

export function nextScheduleBoundary(date: Date): Date {
    const now = minutesOfDay(date);
    const boundary = new Date(date);
    boundary.setSeconds(0, 0);
    if (now < LIGHT_START_MIN) {
        boundary.setHours(LIGHT_START.hour, LIGHT_START.minute);
    } else if (now < DARK_START_MIN) {
        boundary.setHours(DARK_START.hour, DARK_START.minute);
    } else {
        boundary.setDate(boundary.getDate() + 1);
        boundary.setHours(LIGHT_START.hour, LIGHT_START.minute);
    }
    return boundary;
}
