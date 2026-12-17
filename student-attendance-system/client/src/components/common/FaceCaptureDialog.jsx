import React, { useEffect, useRef, useState } from 'react';
import { Camera, ImagePlus, X } from 'lucide-react';
import toast from 'react-hot-toast';
import { Dialog } from './Interface';
import studentService from '../../services/studentService';

/**
 * Registers (or replaces) a student's face template after the student already exists.
 * Requires explicit consent, which the server records with the operator and time.
 */
export default function FaceCaptureDialog({ student, onClose, onRegistered }) {
    const [image, setImage] = useState(null);
    const [consent, setConsent] = useState(false);
    const [camera, setCamera] = useState(false);
    const [busy, setBusy] = useState(false);
    const video = useRef(null);
    const stream = useRef(null);

    const stopCamera = () => {
        stream.current?.getTracks().forEach((track) => track.stop());
        stream.current = null;
        setCamera(false);
    };

    useEffect(() => stopCamera, []);

    const startCamera = async () => {
        stopCamera();
        try {
            stream.current = await navigator.mediaDevices.getUserMedia({
                video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } }
            });
            setCamera(true);
            requestAnimationFrame(() => {
                if (video.current) {
                    video.current.srcObject = stream.current;
                    video.current.play().catch(() => {});
                }
            });
        } catch {
            toast.error('Could not open the camera. Allow camera access or upload a photo.');
        }
    };

    const capture = () => {
        const v = video.current;
        if (!v || v.readyState < 2) {
            toast.error('Camera not ready yet.');
            return;
        }
        const canvas = document.createElement('canvas');
        canvas.width = v.videoWidth || 640;
        canvas.height = v.videoHeight || 480;
        canvas.getContext('2d').drawImage(v, 0, 0, canvas.width, canvas.height);
        setImage(canvas.toDataURL('image/jpeg', 0.9));
        stopCamera();
    };

    const upload = (e) => {
        const file = e.target.files?.[0];
        if (!file) return;
        if (!file.type.startsWith('image/')) {
            toast.error('Choose an image file.');
            return;
        }
        const reader = new FileReader();
        reader.onload = (event) => setImage(event.target.result);
        reader.onerror = () => toast.error('Could not read the image.');
        reader.readAsDataURL(file);
    };

    const submit = async () => {
        if (!image || !consent || busy) return;
        setBusy(true);
        try {
            const result = await studentService.registerFace(student._id || student.id, image, true);
            if (result.success === false) throw new Error(result.message);
            toast.success(result.message || 'Face registered.');
            onRegistered?.();
            onClose();
        } catch (error) {
            toast.error(error.response?.data?.message || error.message || 'Face registration failed.');
        } finally {
            setBusy(false);
        }
    };

    return (
        <Dialog title={`Register face · ${student.name}`} onClose={onClose}>
            <div className="space-y-4">
                {camera ? (
                    <div className="space-y-3">
                        <video ref={video} autoPlay playsInline muted className="w-full h-56 rounded-xl bg-black object-cover" />
                        <div className="flex gap-2">
                            <button type="button" onClick={capture} className="btn-primary flex-1">
                                <Camera className="h-4 w-4 inline mr-1" /> Capture
                            </button>
                            <button type="button" onClick={stopCamera} className="btn-secondary">
                                <X className="h-4 w-4 inline mr-1" /> Cancel
                            </button>
                        </div>
                    </div>
                ) : image ? (
                    <div className="space-y-3">
                        <img src={image} alt="Face to register" className="w-full h-56 rounded-xl object-cover" />
                        <button type="button" onClick={() => setImage(null)} className="btn-secondary w-full">
                            Choose a different photo
                        </button>
                    </div>
                ) : (
                    <div className="flex flex-col sm:flex-row gap-3">
                        <button
                            type="button"
                            onClick={startCamera}
                            className="flex-1 py-5 rounded-xl border-2 border-dashed border-zinc-700 hover:border-zinc-500 flex flex-col items-center gap-2 text-zinc-400"
                        >
                            <Camera className="h-7 w-7" />
                            <span className="text-sm">Use camera</span>
                        </button>
                        <label className="flex-1 py-5 rounded-xl border-2 border-dashed border-zinc-700 hover:border-emerald-700 flex flex-col items-center gap-2 text-zinc-400 cursor-pointer">
                            <ImagePlus className="h-7 w-7" />
                            <span className="text-sm">Upload image</span>
                            <input type="file" accept="image/*" onChange={upload} className="hidden" />
                        </label>
                    </div>
                )}
                <p className="text-xs text-zinc-500">
                    Use a clear, front-facing photo of one person. Registering again replaces the stored
                    template.
                </p>
                <label className="flex items-start gap-2 text-sm text-zinc-300">
                    <input
                        type="checkbox"
                        checked={consent}
                        onChange={(e) => setConsent(e.target.checked)}
                        className="mt-1"
                    />
                    <span>The student has consented to storing a face template for attendance recognition.</span>
                </label>
            </div>
            <div className="dialog-actions">
                <button type="button" className="btn-secondary" onClick={onClose}>
                    Cancel
                </button>
                <button
                    type="button"
                    className="btn-primary disabled:opacity-50"
                    disabled={!image || !consent || busy}
                    onClick={submit}
                >
                    {busy ? 'Registering…' : 'Register face'}
                </button>
            </div>
        </Dialog>
    );
}
