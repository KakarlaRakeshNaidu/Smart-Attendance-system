import React, { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { GraduationCap, Lock, Mail, Eye, EyeOff, CheckCircle, AlertCircle, Loader2 } from 'lucide-react';
import toast from 'react-hot-toast';
import authService from '../../services/authService';
import { passwordProblem, PASSWORD_HINT } from '../../utils/password';

function Shell({ title, subtitle, children }) {
    return (
        <div className="min-h-screen flex items-center justify-center bg-zinc-950 py-12 px-4">
            <div className="max-w-md w-full">
                <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-8">
                    <div className="text-center mb-8">
                        <div className="flex justify-center mb-4">
                            <div className="p-3 bg-zinc-800 rounded-xl border border-zinc-700">
                                <GraduationCap className="h-10 w-10 text-zinc-100" />
                            </div>
                        </div>
                        <h1 className="text-title font-medium text-white">{title}</h1>
                        <p className="text-zinc-400 mt-2 text-sm">{subtitle}</p>
                    </div>
                    {children}
                    <p className="text-center text-sm text-zinc-400 mt-6">
                        <Link to="/login" className="hover:text-primary">
                            Back to sign in
                        </Link>
                    </p>
                </div>
            </div>
        </div>
    );
}

const Notice = ({ tone = 'error', children }) => (
    <div
        role={tone === 'error' ? 'alert' : 'status'}
        className={`rounded-xl border p-4 flex items-start gap-3 mb-6 ${
            tone === 'error' ? 'border-red-500/20 bg-red-500/10 text-red-300' : 'border-emerald-500/20 bg-emerald-500/10 text-emerald-300'
        }`}
    >
        {tone === 'error' ? <AlertCircle className="h-5 w-5 flex-shrink-0 mt-0.5" /> : <CheckCircle className="h-5 w-5 flex-shrink-0 mt-0.5" />}
        <p className="text-sm">{children}</p>
    </div>
);

// /forgot-password — request a reset link by email.
export function ForgotPassword() {
    const [email, setEmail] = useState('');
    const [loading, setLoading] = useState(false);
    const [sent, setSent] = useState('');
    const [error, setError] = useState('');
    async function submit(event) {
        event.preventDefault();
        setLoading(true);
        setError('');
        try {
            const result = await authService.forgotPassword(email.trim());
            setSent(result.message || 'If an active account uses that email, a reset link has been sent.');
        } catch (failure) {
            setError(failure.response?.data?.message || 'Could not request a reset link. Please try again.');
        } finally {
            setLoading(false);
        }
    }
    return (
        <Shell title="Reset your password" subtitle="We will email you a link to choose a new password.">
            {sent ? (
                <Notice tone="success">{sent}</Notice>
            ) : (
                <form onSubmit={submit} className="space-y-4">
                    {error && <Notice>{error}</Notice>}
                    <label className="block text-sm font-medium text-zinc-300" htmlFor="forgot-email">
                        Institutional email
                        <div className="relative mt-2">
                            <Mail className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-zinc-500" />
                            <input
                                id="forgot-email"
                                type="email"
                                className="input-field pl-10"
                                autoComplete="username"
                                value={email}
                                onChange={(event) => setEmail(event.target.value)}
                                required
                                disabled={loading}
                            />
                        </div>
                    </label>
                    <button type="submit" className="btn-primary w-full" disabled={loading}>
                        {loading ? <Loader2 size={16} className="animate-spin" /> : null}
                        {loading ? 'Sending…' : 'Send reset link'}
                    </button>
                </form>
            )}
        </Shell>
    );
}

// /reset-password?token=… — choose a new password with the emailed token.
export function ResetPassword() {
    const [params] = useSearchParams();
    const navigate = useNavigate();
    const token = params.get('token') || '';
    const [form, setForm] = useState({ password: '', confirm: '' });
    const [show, setShow] = useState(false);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState('');
    async function submit(event) {
        event.preventDefault();
        if (form.password !== form.confirm) return setError('Passwords do not match.');
        const problem = passwordProblem(form.password);
        if (problem) return setError(problem);
        setLoading(true);
        setError('');
        try {
            await authService.resetPassword(token, form.password);
            toast.success('Password updated. Sign in with your new password.');
            navigate('/login', { replace: true });
        } catch (failure) {
            setError(failure.response?.data?.message || 'Could not reset the password. Request a new link.');
        } finally {
            setLoading(false);
        }
    }
    if (!token)
        return (
            <Shell title="Reset your password" subtitle="This page needs the link from your reset email.">
                <Notice>
                    The reset link is incomplete. <Link to="/forgot-password" className="underline">Request a new link</Link>.
                </Notice>
            </Shell>
        );
    return (
        <Shell title="Choose a new password" subtitle={PASSWORD_HINT}>
            <form onSubmit={submit} className="space-y-4">
                {error && <Notice>{error}</Notice>}
                {[
                    ['password', 'New password', 'reset-password'],
                    ['confirm', 'Confirm password', 'reset-confirm']
                ].map(([key, label, id]) => (
                    <label key={key} className="block text-sm font-medium text-zinc-300" htmlFor={id}>
                        {label}
                        <div className="relative mt-2">
                            <Lock className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-zinc-500" />
                            <input
                                id={id}
                                type={show ? 'text' : 'password'}
                                className="input-field pl-10 pr-10"
                                autoComplete="new-password"
                                value={form[key]}
                                onChange={(event) => setForm({ ...form, [key]: event.target.value })}
                                required
                                disabled={loading}
                            />
                            {key === 'password' && (
                                <button
                                    type="button"
                                    onClick={() => setShow(!show)}
                                    className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-500 hover:text-zinc-300"
                                    aria-label={show ? 'Hide password' : 'Show password'}
                                >
                                    {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                                </button>
                            )}
                        </div>
                    </label>
                ))}
                <button type="submit" className="btn-primary w-full" disabled={loading}>
                    {loading ? <Loader2 size={16} className="animate-spin" /> : null}
                    {loading ? 'Saving…' : 'Set new password'}
                </button>
            </form>
        </Shell>
    );
}
