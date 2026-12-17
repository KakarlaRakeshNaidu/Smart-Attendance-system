import api from './api';

const FIELDS = [
    'studentId',
    'name',
    'email',
    'password',
    'academicYear',
    'branch',
    'section',
    'subsection',
    'class',
    'faceImage'
];

const studentService = {
    getAllStudents: async () => {
        const response = await api.get('/students');
        return response.data;
    },

    getStudent: async (id) => {
        const response = await api.get(`/students/${id}`);
        return response.data;
    },

    addStudent: async (studentData) => {
        // Both paths send the same fields. Batch fields are sent only when chosen, so a
        // teacher's simple form never places a student into a batch it did not pick.
        const fields = {};
        for (const key of FIELDS) {
            const value = studentData[key];
            if (value !== undefined && value !== null && String(value).trim() !== '') fields[key] = value;
        }
        if (studentData.faceImage) fields.faceConsent = studentData.faceConsent === true;

        if (studentData.profilePhoto instanceof File) {
            const formData = new FormData();
            Object.entries(fields).forEach(([key, value]) => formData.append(key, String(value)));
            formData.append('profilePhoto', studentData.profilePhoto);
            const response = await api.post('/students', formData, {
                headers: { 'Content-Type': 'multipart/form-data' }
            });
            return response.data;
        }

        if (fields.academicYear) fields.academicYear = Number(fields.academicYear);
        const response = await api.post('/students', fields);
        return response.data;
    },

    updateStudent: async (id, studentData) => {
        const response = await api.put(`/students/${id}`, studentData);
        return response.data;
    },

    deleteStudent: async (id) => {
        const response = await api.delete(`/students/${id}`);
        return response.data;
    },

    registerFace: async (id, faceImage, faceConsent) => {
        const response = await api.post(`/students/${id}/register-face`, {
            faceImage,
            faceConsent: faceConsent === true
        });
        return response.data;
    },

    updateProfilePhoto: async (id, faceImage) => {
        const response = await api.put(`/students/${id}/profile-photo`, { faceImage });
        return response.data;
    },

    downloadStudentsCSV: async () => {
        const response = await api.get('/students/download/csv', {
            responseType: 'blob'
        });
        return response.data;
    }
};

export default studentService;
