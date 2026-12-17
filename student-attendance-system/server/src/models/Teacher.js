const mongoose = require('mongoose');

const teacherSchema = new mongoose.Schema({
    accountWasActive: { type: Boolean, select: false },
    status: { type: String, enum: ['active', 'inactive', 'archived'], default: 'active' },
    name: {
        type: String,
        required: [true, 'Name is required'],
        trim: true
    },
    email: {
        type: String,
        required: [true, 'Email is required'],
        unique: true,
        lowercase: true,
        trim: true
    },
    // Legacy credential kept only so scripts/migrate-accounts.js can move old Teacher
    // logins into Account. New profiles never store a password here.
    password: {
        type: String,
        select: false
    },
    subject: {
        type: String,
        default: ''
    },
    description: {
        type: String,
        default: ''
    },
    profilePhoto: {
        type: String,
        default: ''
    },
    createdAt: {
        type: Date,
        default: Date.now
    },
    updatedAt: {
        type: Date,
        default: Date.now
    }
});

teacherSchema.pre('save', function (next) {
    this.updatedAt = Date.now();
    next();
});

module.exports = mongoose.model('Teacher', teacherSchema);
