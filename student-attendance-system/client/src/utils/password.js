// Mirrors the server policy (server/src/utils/password.js) so users get instant feedback.
export const MIN_PASSWORD_LENGTH = 8;
export const PASSWORD_HINT = `At least ${MIN_PASSWORD_LENGTH} characters, including a letter and a number.`;
export function passwordProblem(value) {
    if (typeof value !== 'string' || value.length < MIN_PASSWORD_LENGTH)
        return `Password must contain at least ${MIN_PASSWORD_LENGTH} characters.`;
    if (value.length > 128) return 'Password must contain at most 128 characters.';
    if (!/[A-Za-z]/.test(value) || !/[0-9]/.test(value)) return 'Password must contain at least one letter and one number.';
    return null;
}
