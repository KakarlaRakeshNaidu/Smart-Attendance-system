// Spreadsheet-safe CSV cells. Quoting handles delimiters; a leading apostrophe stops
// Excel/Sheets from evaluating values that start with a formula trigger character.
const FORMULA_START = /^[\s\p{Cc}\p{Cf}]*[=+\-@＝＋－＠]|^[\t\r]/u;
function safeValue(value) {
    const text = String(value ?? '');
    return FORMULA_START.test(text) ? "'" + text : text;
}
const cell = (value) => '"' + safeValue(value).replace(/"/g, '""') + '"';
const row = (values) => values.map(cell).join(',');
const table = (rows) => rows.map(row).join('\r\n');
module.exports = { safeValue, cell, row, table };
