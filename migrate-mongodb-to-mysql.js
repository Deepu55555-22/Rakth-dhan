require('dotenv').config();

const mongoose = require('mongoose');
const { pool, initializeSchema } = require('./database');
const { User, BloodRequest, Donation } = require('./models');

const MONGO_URI = process.env.MONGO_URI || 'mongodb://localhost:27017/rakthdhan';

function sourceIdOf(record) {
    return record._id ? String(record._id) : null;
}

function normalizeEmail(email) {
    return email ? String(email).trim().toLowerCase() : '';
}

async function findUser(email, sourceId, connection) {
    const [rows] = await connection.execute(
        'SELECT id FROM rd_users WHERE source_id = ? OR email = ? LIMIT 1',
        [sourceId, email]
    );
    return rows[0] || null;
}

async function migrateUsers(records, connection) {
    const sourceToTarget = new Map();
    for (const user of records) {
        const sourceId = sourceIdOf(user);
        const email = normalizeEmail(user.email);
        if (!email || !user.password) {
            throw new Error(`MongoDB user ${sourceId || '(unknown id)'} is missing email or password; migration stopped.`);
        }

        let existing = await findUser(email, sourceId, connection);
        if (!existing) {
            const [result] = await connection.execute(
                `INSERT INTO rd_users
                    (source_id, firstName, lastName, email, phone, dateOfBirth, age, blood, state, city,
                     password, totalDonations, lastDonation, createdAt, updatedAt)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
                [
                    sourceId,
                    user.firstName || null,
                    user.lastName || null,
                    email,
                    user.phone || null,
                    user.dateOfBirth || null,
                    user.age || null,
                    user.blood || null,
                    user.state || null,
                    user.city || null,
                    user.password,
                    user.totalDonations || 0,
                    user.lastDonation || null,
                    user.createdAt || new Date(),
                    user.updatedAt || new Date()
                ]
            );
            existing = { id: result.insertId };
        }
        sourceToTarget.set(sourceId, existing.id);
        sourceToTarget.set(email, existing.id);
    }
    return sourceToTarget;
}

async function findRequest(request, sourceId, connection) {
    const legacyId = Number.isInteger(Number(request.legacyId)) ? Number(request.legacyId) : null;
    const [rows] = await connection.execute(
        `SELECT id FROM rd_blood_requests
         WHERE source_id = ? OR (? IS NOT NULL AND legacyId = ?)
         LIMIT 1`,
        [sourceId, legacyId, legacyId]
    );
    return rows[0] || null;
}

async function migrateRequests(records, connection) {
    const sourceToTarget = new Map();
    for (const request of records) {
        const sourceId = sourceIdOf(request);
        const legacyId = Number.isInteger(Number(request.legacyId)) ? Number(request.legacyId) : null;
        let existing = await findRequest(request, sourceId, connection);
        if (!existing) {
            const [result] = await connection.execute(
                `INSERT INTO rd_blood_requests
                    (source_id, legacyId, requesterName, patientName, bloodGroup, unitsNeeded, hospital, address,
                     state, city, location, urgency, medicalCondition, phone, userPhone, email, status, approvedBy,
                     approvedAt, rejectedBy, rejectionReason, rejectedAt, createdAt, updatedAt)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
                [
                    sourceId,
                    legacyId,
                    request.requesterName || null,
                    request.patientName || null,
                    request.bloodGroup || null,
                    request.unitsNeeded || null,
                    request.hospital || null,
                    request.address || null,
                    request.state || null,
                    request.city || null,
                    request.location || null,
                    request.urgency || null,
                    request.medicalCondition || null,
                    request.phone || null,
                    request.userPhone || null,
                    normalizeEmail(request.email) || null,
                    request.status || 'pending',
                    request.approvedBy || null,
                    request.approvedAt || null,
                    request.rejectedBy || null,
                    request.rejectionReason || null,
                    request.rejectedAt || null,
                    request.createdAt || new Date(),
                    request.updatedAt || new Date()
                ]
            );
            existing = { id: result.insertId };
        }
        sourceToTarget.set(sourceId, existing.id);
        if (legacyId !== null) sourceToTarget.set(String(legacyId), existing.id);
    }
    return sourceToTarget;
}

async function migrateDonations(records, requestMap, userMap, connection) {
    let migrated = 0;
    for (const donation of records) {
        const sourceId = sourceIdOf(donation);
        const donorEmail = normalizeEmail(donation.donorEmail);
        const sourceRequestId = String(donation.requestId || '');
        if (!sourceRequestId || !donorEmail || !donation.unitsDonated) {
            throw new Error(`MongoDB donation ${sourceId || '(unknown id)'} has incomplete data; migration stopped.`);
        }
        const requestDbId = requestMap.get(sourceRequestId) || null;
        const donorUserId = userMap.get(donorEmail) || null;
        const requestId = String(requestDbId || sourceRequestId);
        const [existing] = await connection.execute(
            'SELECT id FROM rd_donations WHERE source_id = ? OR (requestId = ? AND donorEmail = ?) LIMIT 1',
            [sourceId, requestId, donorEmail]
        );
        if (existing.length) continue;

        await connection.execute(
            `INSERT INTO rd_donations
                (source_id, requestId, request_db_id, donor_user_id, donorEmail, unitsDonated, donationDate)
             VALUES (?, ?, ?, ?, ?, ?, ?)`,
            [
                sourceId,
                requestId,
                requestDbId,
                donorUserId,
                donorEmail,
                donation.unitsDonated,
                donation.donationDate || new Date()
            ]
        );
        migrated += 1;
    }
    return migrated;
}

async function migrate() {
    await initializeSchema();
    await mongoose.connect(MONGO_URI);
    const connection = await pool.getConnection();
    try {
        const [users, requests, donations] = await Promise.all([
            User.find().lean(),
            BloodRequest.find().lean(),
            Donation.find().lean()
        ]);
        const userMap = await migrateUsers(users, connection);
        const requestMap = await migrateRequests(requests, connection);
        const donationCount = await migrateDonations(donations, requestMap, userMap, connection);
        console.log(`MongoDB records found: ${users.length} users, ${requests.length} requests, ${donations.length} donations.`);
        console.log(`Migration completed; ${userMap.size} user identifiers and ${requestMap.size} request identifiers mapped.`);
        console.log(`New donation records inserted: ${donationCount}. Existing matching records were preserved.`);
    } finally {
        connection.release();
        await mongoose.disconnect();
        await pool.end();
    }
}

migrate().catch(error => {
    console.error('MongoDB-to-MySQL migration failed:', error.message);
    process.exitCode = 1;
});
