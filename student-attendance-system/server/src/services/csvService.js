const { table } = require('../utils/csv');

// Student directory export. Cells are quoted and formula-escaped by utils/csv.
const generateStudentListCSV = (students) =>
    '\uFEFF' +
    table([
        ['S.No', 'Student ID', 'Name', 'Email', 'Year', 'Branch', 'Section', 'Subsection', 'Class', 'Face registered'],
        ...students.map((student, index) => [
            index + 1,
            student.studentId,
            student.name,
            student.email || 'N/A',
            student.academicYear || '',
            student.branch || '',
            student.section || 'N/A',
            student.subsection || '',
            student.class || 'N/A',
            student.faceRegistered ? 'Yes' : 'No'
        ])
    ]);

module.exports = { generateStudentListCSV };
