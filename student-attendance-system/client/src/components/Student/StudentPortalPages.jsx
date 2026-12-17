import { CAMPUS_TIMEZONE } from '../../utils/campus';
import { PageHeader } from '../common/Interface';
import React, { useEffect, useState } from 'react';
import { Link, NavLink, useParams, useSearchParams } from 'react-router-dom';
import { useAuth } from '../../context/authContextState';
import api from '../../services/api';
import Loader from '../common/Loader';
import { NotificationLink } from '../Notifications/notificationState';
import { mediaUrl } from '../../utils/media';
export const campus = (value) =>
    value
        ? new Date(value).toLocaleString('en-IN', {
              timeZone: CAMPUS_TIMEZONE,
              dateStyle: 'medium',
              timeStyle: 'short'
          })
        : '—';
export const errorMessage = (error) =>
    error.response?.data?.message || 'Could not load your information. Please retry.';
const field = 'w-full rounded-xl border border-zinc-700 bg-zinc-900 p-3 text-zinc-100';
export function useStudentData(path) {
    const [data, setData] = useState(null),
        [loading, setLoading] = useState(true),
        [error, setError] = useState(''),
        [version, setVersion] = useState(0);
    useEffect(() => {
        let active = true;
        setLoading(true);
        setError('');
        setData(null);
        api.get(path)
            .then((r) => {
                if (active) setData(r.data);
            })
            .catch((e) => {
                if (active) setError(errorMessage(e));
            })
            .finally(() => {
                if (active) setLoading(false);
            });
        return () => {
            active = false;
        };
    }, [path, version]);
    return { data, loading, error, retry: () => setVersion((v) => v + 1) };
}
export function StudentShell({ title, children }) {
    return (
        <div className="page-stack">
            {title && <PageHeader title={title} />}
            <div className="page-stack">{children}</div>
        </div>
    );
}
export function StudentState({ request }) {
    return request.loading ? (
        <Loader />
    ) : request.error ? (
        <div role="alert" className="card p-5 space-y-3">
            <p className="text-red-300">{request.error}</p>
            <p className="text-zinc-400 text-sm">
                If your linked profile is missing, contact an Administrator.
            </p>
            <button className="btn-secondary" onClick={request.retry}>
                Retry
            </button>
            <Link className="ml-4 text-zinc-300 underline" to="/my-attendance">
                Return to overview
            </Link>
        </div>
    ) : null;
}
export function CourseSummary({ items = [] }) {
    return (
        <section className="card p-5 space-y-3">
            <h2 className="font-medium">Attendance by course</h2>
            <p className="text-sm text-zinc-400">
                Each course, term and class is calculated separately. Only eligible completed, finalised
                lectures count; late counts as present.
            </p>
            {!items.length ? (
                <p className="text-zinc-400">No course enrolments found.</p>
            ) : (
                <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                        <thead>
                            <tr className="text-zinc-400 text-left">
                                <th className="p-2">Course</th>
                                <th className="p-2">Term / class</th>
                                <th className="p-2">Present / late</th>
                                <th className="p-2">Attendance</th>
                            </tr>
                        </thead>
                        <tbody>
                            {items.map((c) => {
                                const s = c.summary || c;
                                return (
                                    <tr key={c.offeringId} className="border-t border-zinc-800">
                                        <td className="p-2">
                                            <Link
                                                className="underline"
                                                to={'/academic/offerings/' + c.offeringId}
                                            >
                                                {c.course?.code || 'Unavailable course'}
                                                <span className="block text-zinc-400">{c.course?.name}</span>
                                            </Link>
                                        </td>
                                        <td className="p-2 text-zinc-400">
                                            {c.term?.name}
                                            <span className="block">
                                                {c.classGroup?.label} {c.classGroup?.section}
                                            </span>
                                        </td>
                                        <td className="p-2">
                                            {s.present} / {s.total} sessions
                                        </td>
                                        <td className="p-2 font-medium">
                                            {s.percentage === null
                                                ? s.dataQuality
                                                    ? 'Incomplete data — percentage unavailable'
                                                    : 'No completed sessions'
                                                : s.percentage + '%'}
                                        </td>
                                    </tr>
                                );
                            })}
                        </tbody>
                    </table>
                </div>
            )}
        </section>
    );
}
export function AttendanceTable({ items = [] }) {
    return !items.length ? (
        <p className="text-zinc-400">No attendance records found.</p>
    ) : (
        <div className="overflow-x-auto">
            <table className="w-full text-sm">
                <thead className="text-zinc-400 text-left">
                    <tr>
                        <th className="p-2">Course / subject</th>
                        <th className="p-2">Session ({CAMPUS_TIMEZONE})</th>
                        <th className="p-2">Status</th>
                        <th className="p-2">Session state</th>
                        <th className="p-2">Marked time</th>
                        <th className="p-2">Correction</th>
                    </tr>
                </thead>
                <tbody>
                    {items.map((r) => (
                        <tr className="border-t border-zinc-800" key={r.recordType + r.id}>
                            <td className="p-2">
                                {r.sessionId ? (
                                    <Link className="underline" to={'/academic/sessions/' + r.sessionId}>
                                        {r.offering?.course?.code} · {r.offering?.course?.name}
                                    </Link>
                                ) : (
                                    <span>
                                        {r.subject || 'No subject'}
                                        <span className="block text-amber-300">Legacy attendance</span>
                                    </span>
                                )}
                                <span className="block text-zinc-400">
                                    {r.offering?.term?.name} {r.offering?.classGroup?.label}{' '}
                                    {r.offering?.classGroup?.section}
                                </span>
                            </td>
                            <td className="p-2 whitespace-nowrap">
                                {campus(r.date)}
                                {r.end && <span className="block text-zinc-400">Until {campus(r.end)}</span>}
                            </td>
                            <td className="p-2 capitalize">
                                {r.status}
                                <span className="block text-amber-300 text-xs">
                                    {r.provisional ? 'Provisional' : ''}
                                </span>
                            </td>
                            <td className="p-2">
                                {r.state || 'Legacy attendance'}
                                <span className="block text-zinc-400">
                                    {r.sessionId ? (r.finalised ? 'Finalised' : 'Unfinalised') : ''}
                                </span>
                            </td>
                            <td className="p-2 whitespace-nowrap">
                                {campus(r.markedAt)}
                                {r.correctedAt && (
                                    <span className="block text-xs text-zinc-400">
                                        Corrected {campus(r.correctedAt)}
                                    </span>
                                )}
                            </td>
                            <td className="p-2">
                                {r.correctionPendingId ? (
                                    <Link
                                        className="underline"
                                        to={
                                            '/attendance-corrections/sessions/' +
                                            r.sessionId +
                                            '/requests/' +
                                            r.correctionPendingId
                                        }
                                    >
                                        Pending correction
                                    </Link>
                                ) : r.correctionAvailable ? (
                                    <Link
                                        className="underline"
                                        to={'/attendance-corrections/sessions/' + r.sessionId}
                                    >
                                        Request correction
                                    </Link>
                                ) : (
                                    <span className="text-xs text-zinc-400">
                                        {r.correctionUnavailableReason || 'Correction unavailable'}
                                    </span>
                                )}
                            </td>
                        </tr>
                    ))}
                </tbody>
            </table>
        </div>
    );
}
export function MyCourses() {
    const request = useStudentData('/student-portal/courses'),
        [scope, setScope] = useState('all');
    const items = (request.data?.items || []).filter((c) => scope === 'all' || c.enrolmentStatus === scope);
    return (
        <StudentShell title="My courses">
            <StudentState request={request} />
            {request.data && (
                <>
                    <label className="block text-sm text-zinc-400">
                        Enrolment view
                        <select
                            aria-label="Enrolment view"
                            className={field + ' mt-1'}
                            value={scope}
                            onChange={(e) => setScope(e.target.value)}
                        >
                            <option value="all">Active and historical enrolments</option>
                            <option value="active">Active</option>
                            <option value="historical">Historical</option>
                            <option value="upcoming">Upcoming</option>
                        </select>
                    </label>
                    {!items.length ? (
                        <p className="card p-5 text-zinc-400">
                            No enrolled courses in this view. Staff manage enrolments.
                        </p>
                    ) : (
                        items.map((c) => (
                            <section className="card p-5 space-y-3" key={c.offeringId}>
                                <h2 className="font-medium">
                                    {c.course?.code} · {c.course?.name}
                                </h2>
                                <p className="text-zinc-400">
                                    {c.term?.name} · {c.classGroup?.label} {c.classGroup?.section}
                                </p>
                                <p className="capitalize">
                                    {c.enrolmentStatus} enrolment · {c.state} offering
                                </p>
                                <p className="text-sm text-zinc-400">
                                    {c.enrolments
                                        .map((e) => e.startDate + ' – ' + e.endDate + ' (' + e.state + ')')
                                        .join('; ') || 'Historical saved roster'}
                                </p>
                                <p>
                                    Assigned Teachers:{' '}
                                    {c.teachers
                                        .map(
                                            (t) =>
                                                t.name +
                                                (t.subject ? ' · ' + t.subject : '') +
                                                ' (' +
                                                t.startDate +
                                                ' – ' +
                                                t.endDate +
                                                ')'
                                        )
                                        .join('; ') || 'No Teacher assignment recorded'}
                                </p>
                                <p>
                                    {c.summary.percentage === null
                                        ? c.summary.dataQuality
                                            ? 'Incomplete data — percentage unavailable'
                                            : 'No completed sessions'
                                        : c.summary.present +
                                          ' / ' +
                                          c.summary.total +
                                          ' completed sessions · ' +
                                          c.summary.percentage +
                                          '%'}
                                </p>
                                <Link
                                    className="btn-secondary inline-block"
                                    to={'/academic/offerings/' + c.offeringId}
                                >
                                    View own course attendance
                                </Link>
                            </section>
                        ))
                    )}
                </>
            )}
        </StudentShell>
    );
}
export function AttendanceHistory({ offeringId = '', courses = [] }) {
    const [params, setParams] = useSearchParams();
    const [form, setForm] = useState(() => Object.fromEntries(params));
    const query = new URLSearchParams(params);
    if (offeringId) query.set('offeringId', offeringId);
    const request = useStudentData('/student-portal/attendance?' + query.toString());
    const terms = [...new Map(courses.filter((c) => c.term).map((c) => [c.term._id, c.term])).values()];
    function apply(e) {
        e.preventDefault();
        const next = new URLSearchParams();
        for (const key of ['offeringId', 'termId', 'from', 'to', 'status', 'source'])
            if (form[key]) next.set(key, form[key]);
        next.set('page', '1');
        setParams(next);
    }
    const page = Number(params.get('page') || 1);
    const changePage = (p) => {
        const next = new URLSearchParams(params);
        next.set('page', String(p));
        setParams(next);
    };
    return (
        <section className="card p-5 space-y-4">
            <p className="text-sm text-zinc-400">
                Dates are inclusive in {CAMPUS_TIMEZONE}. Unfinalised marks are provisional. Cancelled and
                unfinalised sessions are excluded from course percentages. Unmapped legacy records remain
                separate.
            </p>
            <form onSubmit={apply} className="space-y-3">
                <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
                    {!offeringId && (
                        <label>
                            Course offering
                            <select
                                aria-label="Course offering"
                                className={field}
                                value={form.offeringId || ''}
                                onChange={(e) => setForm((f) => ({ ...f, offeringId: e.target.value }))}
                            >
                                <option value="">All my offerings</option>
                                {courses.map((c) => (
                                    <option key={c.offeringId} value={c.offeringId}>
                                        {c.course?.code} · {c.term?.name} · {c.classGroup?.label}{' '}
                                        {c.classGroup?.section}
                                    </option>
                                ))}
                            </select>
                        </label>
                    )}
                    <label>
                        Term
                        <select
                            aria-label="Term"
                            className={field}
                            value={form.termId || ''}
                            onChange={(e) => setForm((f) => ({ ...f, termId: e.target.value }))}
                        >
                            <option value="">All my terms</option>
                            {terms.map((t) => (
                                <option key={t._id} value={t._id}>
                                    {t.name}
                                </option>
                            ))}
                        </select>
                    </label>
                    {['from', 'to'].map((key) => (
                        <label key={key}>
                            {key === 'from' ? 'From date' : 'To date'}
                            <input
                                aria-label={key === 'from' ? 'From date' : 'To date'}
                                className={field}
                                type="date"
                                value={form[key] || ''}
                                onChange={(e) => setForm((f) => ({ ...f, [key]: e.target.value }))}
                            />
                        </label>
                    ))}
                    <label>
                        Status
                        <select
                            aria-label="Status"
                            className={field}
                            value={form.status || ''}
                            onChange={(e) => setForm((f) => ({ ...f, status: e.target.value }))}
                        >
                            <option value="">All statuses</option>
                            {['present', 'absent', 'late', 'not-marked', 'cancelled'].map((s) => (
                                <option key={s} value={s}>
                                    {s.replace('-', ' ')}
                                </option>
                            ))}
                        </select>
                    </label>
                    <label>
                        Record source
                        <select
                            aria-label="Record source"
                            className={field}
                            value={form.source || ''}
                            onChange={(e) => setForm((f) => ({ ...f, source: e.target.value }))}
                        >
                            <option value="">Sessions and legacy</option>
                            <option value="sessions">Sessions</option>
                            <option value="legacy">Legacy attendance</option>
                        </select>
                    </label>
                </div>
                <button className="btn-primary" disabled={request.loading}>
                    Apply filters
                </button>
                <button
                    type="button"
                    className="btn-secondary ml-3"
                    onClick={() => {
                        setForm({});
                        setParams({});
                    }}
                >
                    Clear filters
                </button>
            </form>
            <StudentState request={request} />
            {request.data && (
                <>
                    <AttendanceTable items={request.data.items} />
                    <div className="flex flex-wrap items-center gap-3">
                        <button
                            className="btn-secondary"
                            disabled={page <= 1}
                            onClick={() => changePage(page - 1)}
                        >
                            Previous
                        </button>
                        <span>
                            Page {request.data.pagination.page} of{' '}
                            {Math.max(1, request.data.pagination.pages)} · {request.data.pagination.total}{' '}
                            records
                        </span>
                        <button
                            className="btn-secondary"
                            disabled={page >= request.data.pagination.pages}
                            onClick={() => changePage(page + 1)}
                        >
                            Next
                        </button>
                    </div>
                </>
            )}
        </section>
    );
}
export function MyAttendance() {
    const courses = useStudentData('/student-portal/courses');
    return (
        <StudentShell title="My attendance">
            <StudentState request={courses} />
            {courses.data && <AttendanceHistory courses={courses.data.items} />}
        </StudentShell>
    );
}
export function MyCourse() {
    const { id } = useParams();
    const request = useStudentData('/student-portal/courses/' + id);
    const c = request.data?.item;
    return (
        <StudentShell title="My courses">
            <StudentState request={request} />
            {c && (
                <>
                    <section className="card p-5 space-y-2">
                        <h2 className="text-lg font-medium">
                            {c.course?.code} · {c.course?.name}
                        </h2>
                        <p>
                            {c.term?.name} · {c.classGroup?.label} {c.classGroup?.section}
                        </p>
                        <p className="capitalize">{c.enrolmentStatus} enrolment</p>
                        <p>
                            Assigned Teachers:{' '}
                            {c.teachers.map((t) => t.name).join(', ') || 'No assignment recorded'}
                        </p>
                    </section>
                    <CourseSummary items={[c]} />
                    <AttendanceHistory offeringId={id} courses={[c]} />
                </>
            )}
        </StudentShell>
    );
}
export function MySession() {
    const { id } = useParams();
    const request = useStudentData('/academic/sessions/' + id);
    const s = request.data?.item;
    return (
        <StudentShell title="My attendance">
            <StudentState request={request} />
            {s && (
                <section className="card p-5 space-y-3">
                    <h2 className="font-medium">
                        {s.offering?.course?.code} · {s.offering?.course?.name}
                    </h2>
                    <p>
                        {s.offering?.term?.name} · {s.offering?.classGroup?.label}{' '}
                        {s.offering?.classGroup?.section}
                    </p>
                    <p>
                        {campus(s.scheduledStart)} – {campus(s.scheduledEnd)}
                    </p>
                    <p>Teacher: {s.teacher?.name || 'Unavailable Teacher'}</p>
                    <p>
                        Session: {s.state} · {s.finalised ? 'Finalised' : 'Unfinalised'}
                    </p>
                    <p>
                        My status:{' '}
                        {s.state === 'cancelled' ? 'Cancelled' : s.records[0]?.status || 'Not marked'}
                        {!s.finalised && s.state !== 'cancelled' ? ' (Provisional)' : ''}
                    </p>
                    <p>Marked time: {campus(s.records[0]?.markedAt)}</p>
                    {s.state === 'cancelled' && (
                        <p>Cancellation reason: {s.cancellationReason || 'Not recorded'}</p>
                    )}
                    <Link className="btn-secondary inline-block" to={'/academic/offerings/' + s.offeringId}>
                        View own course attendance
                    </Link>
                    <Link
                        className="btn-secondary inline-block ml-3"
                        to={'/attendance-corrections/sessions/' + id}
                    >
                        Correction request / history
                    </Link>
                </section>
            )}
        </StudentShell>
    );
}
export function ProfileFields({ student }) {
    return (
        <dl className="grid sm:grid-cols-2 gap-4 text-sm">
            {[
                ['Name', student.name],
                ['Student ID', student.studentId],
                ['Email', student.email],
                ['Class', student.class],
                ['Section', student.section]
            ].map(([label, value]) => (
                <div key={label}>
                    <dt className="text-zinc-400">{label}</dt>
                    <dd className="mt-1 break-words">{value || '—'}</dd>
                </div>
            ))}
        </dl>
    );
}
export function MyProfile() {
    const request = useStudentData('/student-portal/profile');
    const [file, setFile] = useState(null),
        [saving, setSaving] = useState(false),
        [message, setMessage] = useState(''),
        [error, setError] = useState('');
    const { user, updateUser } = useAuth();
    async function upload(e) {
        e.preventDefault();
        if (saving) return;
        setError('');
        setMessage('');
        if (!file) {
            setError('Choose a profile photo.');
            return;
        }
        if (file.size > 10 * 1024 * 1024) {
            setError('The maximum photo size is 10 MB.');
            return;
        }
        setSaving(true);
        try {
            const form = new FormData();
            form.append('profilePhoto', file);
            const { data } = await api.put('/student-portal/profile/photo', form, {
                headers: { 'Content-Type': 'multipart/form-data' }
            });
            setMessage(data.message);
            updateUser({ ...user, profilePhoto: data.student.profilePhoto });
            setFile(null);
            request.retry();
        } catch (e) {
            setError(errorMessage(e));
        } finally {
            setSaving(false);
        }
    }
    const s = request.data?.student;
    const photo = mediaUrl(s?.profilePhoto) || '';
    return (
        <StudentShell title="My profile">
            <StudentState request={request} />
            {s && (
                <section className="card p-5 space-y-5">
                    {photo && (
                        <img className="h-28 w-28 object-cover rounded-xl" src={photo} alt="My profile" />
                    )}
                    <ProfileFields student={s} />
                    <p className="text-sm text-zinc-400">
                        Staff manage your academic identity, class/section and login email. These fields are
                        read-only.
                    </p>
                    <form onSubmit={upload} className="space-y-3">
                        <label className="block">
                            Replace profile photo
                            <input
                                aria-label="Replace profile photo"
                                className="block mt-2 max-w-full"
                                type="file"
                                accept="image/jpeg,image/png,image/gif,image/webp"
                                disabled={saving}
                                onChange={(e) => setFile(e.target.files?.[0] || null)}
                            />
                        </label>
                        <p className="text-sm text-zinc-400">
                            JPEG, PNG, GIF or WebP, up to 10 MB. This replaces only your photo, not your
                            registered face. A face embedding is the numeric face representation used for
                            recognition.
                        </p>
                        <button className="btn-primary" disabled={saving || !file}>
                            {saving ? 'Saving…' : 'Save profile photo'}
                        </button>
                    </form>
                    {error && (
                        <p role="alert" className="text-red-300">
                            {error}
                        </p>
                    )}
                    {message && (
                        <p role="status" className="text-emerald-300">
                            {message}
                        </p>
                    )}
                </section>
            )}
        </StudentShell>
    );
}
