const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const crypto = require('crypto');

const accountSchema = new mongoose.Schema(
    {
        subject: { type: String, default: '' },
        description: { type: String, default: '' },
        profilePhoto: { type: String, default: '' },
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
        passwordHash: {
            type: String,
            required: [true, 'Password is required'],
            select: false
        },
        role: {
            type: String,
            enum: ['student', 'teacher', 'admin'],
            required: [true, 'Role is required']
        },
        isActive: {
            type: Boolean,
            default: false
        },
        teacherProfileId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'Teacher'
        },
        studentProfileId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'Student'
        },
        activationTokenHash: {
            type: String,
            select: false
        },
        activationTokenExpiry: {
            type: Date,
            select: false
        },
        // Incremented on password change/reset; tokens signed with an older version are rejected.
        tokenVersion: { type: Number, default: 0 },
        resetTokenHash: { type: String, select: false },
        resetTokenExpiry: { type: Date, select: false }
    },
    { timestamps: true }
);

accountSchema.index({ teacherProfileId: 1 }, { unique: true, sparse: true, name: 'unique_teacher_profile' });
accountSchema.index({ studentProfileId: 1 }, { unique: true, sparse: true, name: 'unique_student_profile' });

accountSchema.methods.setPassword = async function (plainText) {
    this.passwordHash = await bcrypt.hash(plainText, 12);
};

// Replace the password and revoke every previously issued session token.
accountSchema.methods.replacePassword = async function (plainText) {
    await this.setPassword(plainText);
    this.tokenVersion = (this.tokenVersion || 0) + 1;
    this.resetTokenHash = undefined;
    this.resetTokenExpiry = undefined;
};

const sha256 = (value) => crypto.createHash('sha256').update(String(value)).digest('hex');
accountSchema.methods.generateResetToken = function (ttlMinutes = 60) {
    const rawToken = crypto.randomBytes(32).toString('hex');
    this.resetTokenHash = sha256(rawToken);
    this.resetTokenExpiry = new Date(Date.now() + ttlMinutes * 60 * 1000);
    return rawToken;
};
accountSchema.statics.hashToken = sha256;

accountSchema.methods.setRawHash = function (existingHash) {
    this.passwordHash = existingHash;
};

accountSchema.methods.comparePassword = async function (candidatePassword) {
    return bcrypt.compare(candidatePassword, this.passwordHash);
};

accountSchema.methods.generateActivationToken = function (ttlMinutes = 4320) {
    const rawToken = crypto.randomBytes(32).toString('hex');
    this.activationTokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
    this.activationTokenExpiry = new Date(Date.now() + ttlMinutes * 60 * 1000);
    return rawToken;
};

accountSchema.methods.verifyActivationToken = function (rawToken) {
    if (!this.activationTokenHash || !this.activationTokenExpiry) return false;
    if (this.activationTokenExpiry < new Date()) return false;
    const hash = sha256(rawToken);
    return crypto.timingSafeEqual(Buffer.from(hash), Buffer.from(this.activationTokenHash));
};

accountSchema.methods.consumeActivationToken = function () {
    this.isActive = true;
    this.activationTokenHash = undefined;
    this.activationTokenExpiry = undefined;
};

accountSchema.methods.toPublicJSON = function () {
    return {
        id: this._id,
        name: this.name,
        email: this.email,
        role: this.role,
        isActive: this.isActive,
        activationPending: !this.isActive && Boolean(this.activationTokenHash),
        teacherProfileId: this.teacherProfileId,
        studentProfileId: this.studentProfileId,
        createdAt: this.createdAt,
        updatedAt: this.updatedAt
    };
};

accountSchema.plugin(require('./notificationSource'));
module.exports = mongoose.model('Account', accountSchema);
