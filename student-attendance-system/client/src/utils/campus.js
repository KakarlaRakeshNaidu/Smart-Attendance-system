// Campus timezone for displaying and choosing attendance dates. Must match CAMPUS_TIMEZONE on the server.
export const CAMPUS_TIMEZONE = import.meta.env.VITE_CAMPUS_TIMEZONE || 'Asia/Kolkata';
const offsetFormat = new Intl.DateTimeFormat('en-US', { timeZone: CAMPUS_TIMEZONE, timeZoneName: 'longOffset' });
// UTC offset such as "+05:30" used by the campus on the given YYYY-MM-DD day.
export function campusOffset(day) {
    const date = day ? new Date(day + 'T12:00:00Z') : new Date();
    const name = offsetFormat.formatToParts(date).find((p) => p.type === 'timeZoneName')?.value || 'GMT';
    const match = name.match(/GMT([+-])(\d{1,2})(?::?(\d{2}))?/);
    return match ? `${match[1]}${match[2].padStart(2, '0')}:${match[3] || '00'}` : '+00:00';
}
// Today's date (YYYY-MM-DD) on campus.
export const campusToday = (value = new Date()) =>
    new Intl.DateTimeFormat('en-CA', { timeZone: CAMPUS_TIMEZONE, year: 'numeric', month: '2-digit', day: '2-digit' }).format(value);
