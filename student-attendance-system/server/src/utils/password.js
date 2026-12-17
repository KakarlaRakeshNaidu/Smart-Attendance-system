// One password policy for activation, reset, change and admin-set passwords.
const MIN_PASSWORD_LENGTH = 8;
const MAX_PASSWORD_LENGTH = 128;
function passwordProblem(value) {
    if (typeof value !== 'string' || value.length < MIN_PASSWORD_LENGTH)
        return `Password must contain at least ${MIN_PASSWORD_LENGTH} characters.`;
    if (value.length > MAX_PASSWORD_LENGTH) return `Password must contain at most ${MAX_PASSWORD_LENGTH} characters.`;
    if (!/[A-Za-z]/.test(value) || !/[0-9]/.test(value)) return 'Password must contain at least one letter and one number.';
    return null;
}
function assertPassword(value) {
    const problem = passwordProblem(value);
    if (problem) throw { status: 400, publicMessage: problem };
}
module.exports = { MIN_PASSWORD_LENGTH, passwordProblem, assertPassword };
