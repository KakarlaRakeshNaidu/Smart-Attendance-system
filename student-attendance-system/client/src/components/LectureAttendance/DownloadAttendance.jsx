import { CAMPUS_TIMEZONE } from '../../utils/campus';
import React, { useState } from 'react';
import attendanceService from '../../services/attendanceService';
import { Download, Calendar } from 'lucide-react';
import toast from 'react-hot-toast';

const DownloadAttendance = () => {
    const [source, setSource] = useState('all');
    const today = new Intl.DateTimeFormat('en-CA', {
        timeZone: CAMPUS_TIMEZONE,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit'
    }).format(new Date());
    const [activeTab, setActiveTab] = useState('single');
    const [date, setDate] = useState(today);
    const [fromDate, setFromDate] = useState(today);
    const [toDate, setToDate] = useState(today);
    const [loading, setLoading] = useState(false);

    const handleDownload = async () => {
        setLoading(true);
        try {
            let responseData;
            let filename;

            if (activeTab === 'single') {
                responseData = await attendanceService.downloadAttendanceCSV(date, source);
                filename = `attendance_${date}.csv`;
            } else {
                responseData = await attendanceService.downloadAttendanceCSVRange(fromDate, toDate, source);
                filename = `attendance_${fromDate}_to_${toDate}.csv`;
            }

            // Check if response data is valid
            if (!responseData) {
                toast.error('Failed to retrieve attendance data');
                setLoading(false);
                return;
            }

            // Ensure we have a proper Blob
            let blob;
            if (responseData instanceof Blob) {
                blob = responseData;
            } else {
                // Convert ArrayBuffer, string, or other types to Blob
                blob = new Blob([responseData], { type: 'text/csv' });
            }

            // Read the text to check if it's a JSON error response
            const text = await blob.text();

            if (text.startsWith('{') && text.includes('success')) {
                try {
                    const errorData = JSON.parse(text);
                    if (errorData.success === false) {
                        toast.error(errorData.message || 'Failed to download attendance');
                        setLoading(false);
                        return;
                    }
                } catch (e) {
                    // Not JSON, continue with download
                }
            }

            // Download the file
            const downloadBlob = new Blob([text], { type: 'text/csv' });
            const url = window.URL.createObjectURL(downloadBlob);
            const a = document.createElement('a');
            a.href = url;
            a.download = filename;
            document.body.appendChild(a);
            a.click();
            window.URL.revokeObjectURL(url);
            document.body.removeChild(a);
            toast.success('Attendance CSV downloaded successfully');
        } catch (error) {
            console.error('Download error:', error);
            if (error.message) {
                toast.error(error.message);
            } else {
                toast.error('Failed to download attendance');
            }
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="max-w-md mx-auto">
            <h2 className="text-section mb-4 flex items-center">
                <Download className="h-5 w-5 mr-2 text-primary" />
                Download attendance
            </h2>

            <label className="block text-sm text-zinc-400 mb-4">
                Records
                <select
                    aria-label="Download records"
                    className="input-field mt-1"
                    value={source}
                    onChange={(e) => setSource(e.target.value)}
                >
                    <option value="all">All attendance</option>
                    <option value="sessions">Course/session attendance</option>
                    <option value="legacy">Legacy attendance</option>
                </select>
            </label>
            <p className="text-sm text-zinc-400 mb-4">
                Dates use {CAMPUS_TIMEZONE}. CSVs include course, term, class, session identity and finalisation
                state; multiple lectures are not combined.
            </p>
            {/* Tabs */}
            <div className="flex border-b border-gray-200 mb-6">
                <button
                    onClick={() => setActiveTab('single')}
                    className={`flex-1 py-3 text-center font-medium transition-colors ${
                        activeTab === 'single'
                            ? 'text-primary border-b-2 border-primary'
                            : 'text-gray-600 hover:text-gray-800'
                    }`}
                >
                    <Calendar className="h-4 w-4 inline mr-2" />
                    Single date
                </button>
                <button
                    onClick={() => setActiveTab('range')}
                    className={`flex-1 py-3 text-center font-medium transition-colors ${
                        activeTab === 'range'
                            ? 'text-primary border-b-2 border-primary'
                            : 'text-gray-600 hover:text-gray-800'
                    }`}
                >
                    <Calendar className="h-4 w-4 inline mr-2" />
                    Date range
                </button>
            </div>

            <div className="space-y-4">
                {/* Single Date Tab */}
                {activeTab === 'single' && (
                    <div>
                        <label className="block text-sm font-medium text-gray-700 mb-2">Select date</label>
                        <div className="relative">
                            <Calendar className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-gray-400 pointer-events-none" />
                            <input
                                type="date"
                                value={date}
                                onChange={(e) => setDate(e.target.value)}
                                className="input-field pl-10"
                            />
                        </div>
                    </div>
                )}

                {/* Date Range Tab */}
                {activeTab === 'range' && (
                    <>
                        <div>
                            <label className="block text-sm font-medium text-gray-700 mb-2">From date</label>
                            <div className="relative">
                                <Calendar className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-gray-400 pointer-events-none" />
                                <input
                                    type="date"
                                    value={fromDate}
                                    onChange={(e) => setFromDate(e.target.value)}
                                    className="input-field pl-10"
                                />
                            </div>
                        </div>
                        <div>
                            <label className="block text-sm font-medium text-gray-700 mb-2">To date</label>
                            <div className="relative">
                                <Calendar className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-gray-400 pointer-events-none" />
                                <input
                                    type="date"
                                    value={toDate}
                                    onChange={(e) => setToDate(e.target.value)}
                                    className="input-field pl-10"
                                />
                            </div>
                        </div>
                    </>
                )}

                <button
                    onClick={handleDownload}
                    disabled={loading}
                    className="w-full btn-primary flex items-center justify-center gap-2"
                >
                    {loading ? (
                        <div className="h-5 w-5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                    ) : (
                        <>
                            <Download className="h-5 w-5" />
                            Download CSV
                        </>
                    )}
                </button>
            </div>
        </div>
    );
};

export default DownloadAttendance;
