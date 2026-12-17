import api from './api';
import { readSession, writeSession, clearSession, replaceToken } from './authStorage';

const authService = {
    login: async (email, password, remember = true) => {
        const response = await api.post('/auth/login', { email, password });
        if (response.data.token) {
            writeSession(response.data.token, response.data.user, remember);
        }
        return response.data;
    },

    // Clears the local session and asks the server to drop the media cookie.
    logout: () => {
        clearSession();
        api.post('/auth/logout').catch(() => {});
    },

    getMe: async () => {
        const response = await api.get('/auth/me', { timeout: 15000 });
        return response.data;
    },

    // A password change signs out every other session; keep this one with the returned token.
    changePassword: async (currentPassword, newPassword) => {
        const response = await api.put('/auth/change-password', { currentPassword, newPassword });
        if (response.data.token) replaceToken(response.data.token);
        return response.data;
    },

    activate: async (token, password) => {
        const response = await api.post('/auth/activate', { token, password });
        return response.data;
    },

    forgotPassword: async (email) => {
        const response = await api.post('/auth/forgot-password', { email });
        return response.data;
    },

    resetPassword: async (token, password) => {
        const response = await api.post('/auth/reset-password', { token, password });
        return response.data;
    },

    getCurrentUser: () => {
        try {
            const u = readSession('user');
            return u ? JSON.parse(u) : null;
        } catch {
            return null;
        }
    },

    isAuthenticated: () => !!readSession('token'),
    getActivationContext: async (token) => {
        const response = await api.get(`/auth/activation-context?token=${encodeURIComponent(token)}`);
        return response.data;
    }
};

export default authService;
