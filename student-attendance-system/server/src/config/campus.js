// Single source for the campus timezone. Every campus date, day boundary and
// CSV timestamp is derived from CAMPUS_TIMEZONE (an IANA name, default Asia/Kolkata).
const TIMEZONE = process.env.CAMPUS_TIMEZONE || 'Asia/Kolkata';
// Fail fast at startup on an invalid timezone instead of mis-dating attendance.
new Intl.DateTimeFormat('en-CA', { timeZone: TIMEZONE });

const offsetFormat = new Intl.DateTimeFormat('en-US', { timeZone: TIMEZONE, timeZoneName: 'longOffset' });
// Returns the UTC offset ("+05:30") the campus timezone uses on the given YYYY-MM-DD day.
function offsetFor(day) {
    const name = offsetFormat.formatToParts(new Date(day + 'T12:00:00Z')).find((p) => p.type === 'timeZoneName')?.value || 'GMT';
    const match = name.match(/GMT([+-])(\d{1,2})(?::?(\d{2}))?/);
    if (!match) return '+00:00';
    return `${match[1]}${match[2].padStart(2, '0')}:${match[3] || '00'}`;
}
const dayStart = (day) => new Date(`${day}T00:00:00${offsetFor(day)}`);
const dayEnd = (day) => new Date(`${day}T23:59:59.999${offsetFor(day)}`);
const dateFormat = new Intl.DateTimeFormat('en-CA', { timeZone: TIMEZONE, year: 'numeric', month: '2-digit', day: '2-digit' });
const campusDate = (value) => dateFormat.format(new Date(value));
const campusDateTime = (value) => (value ? new Date(value).toLocaleString('en-GB', { timeZone: TIMEZONE }) : '');

module.exports = { TIMEZONE, offsetFor, dayStart, dayEnd, campusDate, campusDateTime };
