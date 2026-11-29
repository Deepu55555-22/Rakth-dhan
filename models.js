const mongoose = require('mongoose');

const userSchema = new mongoose.Schema({
    firstName: String,
    lastName: String,
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    phone: String,
    dateOfBirth: Date,
    age: Number,
    blood: String,
    state: String,
    city: String,
    password: { type: String, required: true },
    totalDonations: { type: Number, default: 0 },
    lastDonation: Date
}, { timestamps: true });

const bloodRequestSchema = new mongoose.Schema({
    legacyId: { type: Number, unique: true, sparse: true },
    requesterName: String,
    patientName: String,
    bloodGroup: String,
    unitsNeeded: Number,
    hospital: String,
    address: String,
    state: String,
    city: String,
    location: String,
    urgency: String,
    medicalCondition: String,
    phone: String,
    userPhone: String,
    email: { type: String, lowercase: true, trim: true },
    status: { type: String, default: 'pending' },
    approvedBy: String,
    approvedAt: Date,
    rejectedBy: String,
    rejectionReason: String,
    rejectedAt: Date
}, { timestamps: true });

const donationSchema = new mongoose.Schema({
    requestId: { type: mongoose.Schema.Types.Mixed, required: true },
    donorEmail: { type: String, required: true, lowercase: true, trim: true },
    unitsDonated: { type: Number, required: true },
    donationDate: { type: Date, required: true }
}, { timestamps: true });

donationSchema.index({ requestId: 1, donorEmail: 1 }, { unique: true });

module.exports = {
    User: mongoose.models.User || mongoose.model('User', userSchema),
    BloodRequest: mongoose.models.BloodRequest || mongoose.model('BloodRequest', bloodRequestSchema),
    Donation: mongoose.models.Donation || mongoose.model('Donation', donationSchema)
};
