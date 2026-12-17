import React, { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import authService from '../services/authService';
import { readSession, saveUser } from '../services/authStorage';

import { AuthContext } from './authContextState';
const validUser = (user) => user && ['student', 'teacher', 'admin'].includes(user.role);

export const AuthProvider = ({ children }) => {
    // Authenticate with the server before rendering protected content.
    const [user, setUser] = useState(null);
    const [loading, setLoading] = useState(true);
    const revision = useRef(0);
    const navigate = useNavigate();

    const clearAuth = () => {
        revision.current++;
        authService.logout();
        setUser(null);
    };
    const checkAuth = async () => {
        const requestRevision = ++revision.current;
        try {
            const response = readSession('token') ? await authService.getMe() : null;
            if (requestRevision !== revision.current) return;
            if (response?.success && validUser(response.user)) {
                setUser(response.user);
                saveUser(response.user);
                localStorage.removeItem('teacher');
            } else {
                clearAuth();
                setLoading(false);
            }
        } catch (error) {
            if (requestRevision !== revision.current) return;
            // Only a rejected session signs the user out. A network blip or server restart keeps
            // the cached profile so the page does not bounce to the login screen.
            const cached = authService.getCurrentUser();
            if (!error.response && validUser(cached)) setUser(cached);
            else if (error.response?.status === 401 || !validUser(cached)) clearAuth();
            else setUser(cached);
            setLoading(false);
        } finally {
            if (requestRevision === revision.current) setLoading(false);
        }
    };
    useEffect(() => {
        const expired = () => {
            clearAuth();
            setLoading(false);
            navigate('/login', { replace: true });
        };
        window.addEventListener('auth:expired', expired);
        checkAuth();
        return () => {
            revision.current++;
            window.removeEventListener('auth:expired', expired);
        };
    }, []);

    // `from` is the page that sent the user to /login; return there after signing in.
    const login = async (email, password, remember = true, from = null) => {
        revision.current++;
        const response = await authService.login(email, password, remember);
        if (response.success && validUser(response.user)) {
            setUser(response.user);
            setLoading(false);
            const home = { teacher: '/dashboard', admin: '/admin/dashboard', student: '/student/dashboard' }[
                response.user.role
            ];
            const safeFrom = typeof from === 'string' && from.startsWith('/') && !from.startsWith('//') && from !== '/login';
            navigate(safeFrom ? from : home, { replace: true });
        }
        return response;
    };
    const logout = () => {
        clearAuth();
        navigate('/login', { replace: true });
    };
    const updateUser = (updatedUser) => {
        if (!validUser(updatedUser)) return;
        setUser(updatedUser);
        saveUser(updatedUser);
    };
    // Profile responses have a profile ID, not the Account ID or role.
    const updateTeacher = (profile) => {
        setUser((current) => {
            if (!['teacher', 'admin'].includes(current?.role)) return current;
            const updated = { ...current };
            for (const field of ['name', 'email', 'subject', 'description', 'profilePhoto']) {
                if (profile[field] !== undefined) updated[field] = profile[field];
            }
            saveUser(updated);
            return updated;
        });
    };
    const value = {
        user,
        teacher: ['teacher', 'admin'].includes(user?.role) ? user : null,
        loading,
        isAuthenticated: !!user,
        role: user?.role || null,
        login,
        logout,
        updateUser,
        updateTeacher,
        checkAuth,
        clearAuth
    };
    return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};
export default AuthProvider;

export { useAuth } from './authContextState';
