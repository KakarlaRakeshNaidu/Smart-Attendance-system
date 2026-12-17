const { LectureSession } = require('../models/Academic');

/**
 * Teachers sometimes forget to finalise a lecture after marking. Unfinalised sessions never count
 * in percentages, reports or alerts, so a lecture whose attendance was started is finalised
 * automatically AUTO_FINALISE_HOURS after it ended: unmarked roster students become absent,
 * exactly as with a manual finalise. Set AUTO_FINALISE_HOURS=0 to disable.
 * Sessions where attendance was never started are left alone (nothing was captured).
 */
const hours = () => {
    const value = Number(process.env.AUTO_FINALISE_HOURS ?? 12);
    return Number.isFinite(value) && value >= 0 ? value : 12;
};

async function finaliseOne(session, now) {
    const records = session.records.map((r) => r.toObject());
    const marked = new Set(records.map((r) => String(r.studentId)));
    for (const entry of session.roster)
        if (!marked.has(String(entry.studentId)))
            records.push({ studentId: entry.studentId, status: 'absent', method: 'finalisation', markedAt: now });
    // Same optimistic revision check as manual changes, so a concurrent teacher edit wins.
    return LectureSession.findOneAndUpdate(
        { _id: session._id, revision: session.revision, state: 'scheduled', finalised: { $ne: true } },
        {
            $set: { records, state: 'completed', finalised: true, finalisedAt: now, autoFinalised: true, updatedAt: now },
            $inc: { revision: 1 }
        },
        { new: true, runValidators: true }
    );
}

async function tick(limit = 50) {
    const delay = hours();
    if (!delay) return 0;
    const now = new Date();
    const due = await LectureSession.find({
        state: 'scheduled',
        finalised: { $ne: true },
        attendanceStarted: true,
        'roster.0': { $exists: true },
        scheduledEnd: { $lte: new Date(now.getTime() - delay * 3600000) }
    })
        .sort({ scheduledEnd: 1, _id: 1 })
        .limit(limit);
    let finalised = 0;
    for (const session of due) if (await finaliseOne(session, now)) finalised++;
    return finalised;
}

function startWorker(intervalMs = 10 * 60 * 1000) {
    let stopped = false,
        timer,
        running;
    const run = async () => {
        if (stopped) return;
        try {
            running = tick();
            await running;
        } catch {
            console.error('Automatic lecture finalisation deferred; it will retry.');
        } finally {
            if (!stopped) {
                timer = setTimeout(run, intervalMs);
                timer.unref();
            }
        }
    };
    run();
    return async () => {
        stopped = true;
        clearTimeout(timer);
        await running?.catch(() => {});
    };
}

module.exports = { tick, startWorker, hours };
