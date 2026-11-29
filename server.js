require('dotenv').config();

const express = require('express');
const cors = require('cors');
const bcrypt = require('bcryptjs');
const nodemailer = require('nodemailer');
const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const fs = require('fs');
const path = require('path');
const { pool, initializeSchema } = require('./database');

const app = express();
const allowedOrigins = new Set(
    (process.env.CORS_ORIGINS || 'http://localhost:5000,http://127.0.0.1:5000,http://localhost:8000,http://127.0.0.1:8000')
        .split(',')
        .map(origin => origin.trim())
        .filter(Boolean)
);
app.use(cors({
    origin(origin, callback) {
        callback(null, !origin || allowedOrigins.has(origin));
    }
}));
app.use(express.json());

const PORT = Number(process.env.PORT || 5000);
const resetTokens = new Map();
const VALID_BLOOD_GROUPS = new Set(['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-']);
const VALID_REQUEST_STATUSES = new Set(['pending', 'approved', 'assigned', 'completed', 'cancelled']);

function normalizeEmail(email) {
    return email ? String(email).trim().toLowerCase() : '';
}

function authenticateToken(req, res, next) {
    if (!process.env.JWT_SECRET) {
        return res.status(503).json({ success: false, message: 'Authentication is not configured.' });
    }
    const authorization = req.get('authorization') || '';
    const token = authorization.startsWith('Bearer ') ? authorization.slice(7) : '';
    if (!token) {
        return res.status(401).json({ success: false, message: 'Authentication required.' });
    }
    try {
        req.auth = jwt.verify(token, process.env.JWT_SECRET);
        next();
    } catch (error) {
        return res.status(401).json({ success: false, message: 'Invalid or expired authentication token.' });
    }
}

function requireRole(role) {
    return (req, res, next) => {
        authenticateToken(req, res, () => {
            if (req.auth.role !== role) {
                return res.status(403).json({ success: false, message: 'Access denied.' });
            }
            next();
        });
    };
}

const requireAdmin = requireRole('admin');
const requireUser = requireRole('user');

function validEmail(email) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email || '').trim());
}

function isStrongPassword(password) {
    return typeof password === 'string' && password.length >= 8 &&
        /[a-z]/.test(password) && /[A-Z]/.test(password) &&
        /\d/.test(password) && /[!@#$%^&*]/.test(password);
}

function ageFromDateOfBirth(value) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(value || ''))) return null;
    const date = new Date(`${value}T00:00:00.000Z`);
    if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) return null;
    const today = new Date();
    let age = today.getUTCFullYear() - date.getUTCFullYear();
    if (today.getUTCMonth() < date.getUTCMonth() ||
        (today.getUTCMonth() === date.getUTCMonth() && today.getUTCDate() < date.getUTCDate())) {
        age -= 1;
    }
    return age;
}

function normalizePhoneNumber(phone) {
    const raw = String(phone || '').trim();
    const digits = raw.replace(/\D/g, '');
    if (!digits) return '';
    if (digits.length === 10) return `+91${digits}`;
    if (digits.length === 11 && digits.startsWith('0')) return `+91${digits.slice(1)}`;
    if (digits.length === 12 && digits.startsWith('91')) return `+${digits}`;
    return raw.startsWith('+') ? raw : raw;
}

function publicUser(row) {
    if (!row) return null;
    const { password, source_id: sourceId, ...user } = row;
    return {
        ...user,
        id: row.id,
        _id: sourceId || String(row.id),
        phone: normalizePhoneNumber(row.phone)
    };
}

function mapRequestForClient(row) {
    return {
        id: row.legacyId || row.id,
        requesterName: row.requesterName,
        patientName: row.patientName,
        bloodGroup: row.bloodGroup,
        blood_type: row.bloodGroup,
        unitsNeeded: row.unitsNeeded,
        quantity: row.unitsNeeded,
        hospital: row.hospital,
        address: row.address,
        state: row.state,
        city: row.city,
        location: row.location,
        urgency: row.urgency,
        medicalCondition: row.medicalCondition,
        reason: row.medicalCondition,
        phone: normalizePhoneNumber(row.phone),
        userPhone: normalizePhoneNumber(row.userPhone),
        email: row.email,
        status: row.status,
        createdAt: row.createdAt,
        created_at: row.createdAt,
        updatedAt: row.updatedAt,
        updated_at: row.updatedAt
    };
}

async function findUserByEmail(email, executor = pool, forUpdate = false) {
    const [rows] = await executor.execute(
        `SELECT * FROM rd_users WHERE email = ? LIMIT 1${forUpdate ? ' FOR UPDATE' : ''}`,
        [normalizeEmail(email)]
    );
    return rows[0] || null;
}

async function findRequestById(id, executor = pool, forUpdate = false) {
    const value = String(id || '').trim();
    if (/^\d+$/.test(value)) {
        const [rows] = await executor.execute(
            `SELECT * FROM rd_blood_requests WHERE id = ? OR legacyId = ? LIMIT 1${forUpdate ? ' FOR UPDATE' : ''}`,
            [value, value]
        );
        return rows[0] || null;
    }
    if (/^[a-f\d]{24}$/i.test(value)) {
        const [rows] = await executor.execute(
            `SELECT * FROM rd_blood_requests WHERE source_id = ? LIMIT 1${forUpdate ? ' FOR UPDATE' : ''}`,
            [value]
        );
        return rows[0] || null;
    }
    return null;
}

function mapStateToCountry(state) {
    return state ? 'India' : 'Unknown';
}

let emailTransporter = null;
function getEmailTransporter() {
    if (emailTransporter) return emailTransporter;
    try {
        const configPath = path.join(__dirname, 'email-config.json');
        const config = fs.existsSync(configPath)
            ? JSON.parse(fs.readFileSync(configPath, 'utf8'))
            : { gmail: {} };
        const password = process.env.GMAIL_APP_PASSWORD || config.gmail?.app_password || '';
        if (!password || password.startsWith('your_')) {
            console.warn('Email is not configured: set GMAIL_APP_PASSWORD or email-config.json.');
            return null;
        }
        emailTransporter = nodemailer.createTransport({
            service: 'gmail',
            auth: {
                user: process.env.GMAIL_USER || config.gmail?.user,
                pass: password
            }
        });
    } catch (error) {
        console.warn('Could not configure email transporter:', error.message);
    }
    return emailTransporter;
}

app.get('/health', async (req, res) => {
    try {
        await pool.query('SELECT 1');
        res.json({ success: true, mysql: 'connected' });
    } catch (error) {
        console.error('MySQL health check failed:', error.message);
        res.status(503).json({ success: false, mysql: 'disconnected' });
    }
});

app.post('/admin/login', (req, res) => {
    const username = String(req.body?.username || '').trim();
    const password = String(req.body?.password || '');
    const configuredUsername = process.env.ADMIN_USERNAME;
    const configuredPassword = process.env.ADMIN_PASSWORD;
    if (!configuredUsername || !configuredPassword || !process.env.JWT_SECRET) {
        return res.status(503).json({ success: false, message: 'Admin authentication is not configured.' });
    }
    if (username !== configuredUsername || password !== configuredPassword) {
        return res.status(401).json({ success: false, message: 'Invalid credentials. Access denied.' });
    }

    const token = jwt.sign(
        { sub: username, username, role: 'admin' },
        process.env.JWT_SECRET,
        { expiresIn: '24h' }
    );
    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
    res.json({
        success: true,
        token,
        expiresAt,
        username,
        email: 'admin@rakthdhan.com'
    });
});

app.post('/register', async (req, res) => {
    try {
        const { firstName, lastName, email, phone, dateOfBirth, blood, state, city, password } = req.body;
        const normalizedEmail = normalizeEmail(email);
        if (!validEmail(normalizedEmail) || typeof password !== 'string') {
            return res.status(400).json({ success: false, message: 'A valid email and password are required.' });
        }
        if (!isStrongPassword(password)) {
            return res.status(400).json({
                success: false,
                message: 'Password must be at least 8 characters and include uppercase, lowercase, number, and special character.'
            });
        }
        const calculatedAge = ageFromDateOfBirth(dateOfBirth);
        if (calculatedAge === null || calculatedAge < 18 || calculatedAge > 120) {
            return res.status(400).json({ success: false, message: 'A valid date of birth for donors aged 18 or older is required.' });
        }
        const phoneDigits = String(phone || '').replace(/\D/g, '');
        if (phoneDigits.length < 10 || phoneDigits.length > 15) {
            return res.status(400).json({ success: false, message: 'A valid phone number is required.' });
        }
        if (!VALID_BLOOD_GROUPS.has(String(blood || '').toUpperCase())) {
            return res.status(400).json({ success: false, message: 'Invalid blood group.' });
        }
        await pool.execute(
            `INSERT INTO rd_users
                (firstName, lastName, email, phone, dateOfBirth, age, blood, state, city, password)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
                firstName || null,
                lastName || null,
                normalizedEmail,
                normalizePhoneNumber(phone) || null,
                dateOfBirth || null,
                calculatedAge,
                blood || null,
                state || null,
                city || null,
                await bcrypt.hash(password, 10)
            ]
        );
        res.json({ success: true });
    } catch (error) {
        if (error.code === 'ER_DUP_ENTRY') {
            return res.status(400).json({ success: false, message: 'You are already registered as a donor with this email.' });
        }
        console.error('Register error:', error);
        res.status(500).json({ success: false, message: 'Registration failed' });
    }
});

app.post('/login', async (req, res) => {
    try {
        if (!validEmail(req.body?.email) || typeof req.body?.password !== 'string') {
            return res.status(400).json({ success: false, message: 'A valid email and password are required.' });
        }
        const user = await findUserByEmail(req.body.email);
        if (!user) return res.status(401).json({ success: false, message: 'Invalid email or password' });
        let valid = await bcrypt.compare(req.body.password || '', user.password);
        if (!valid && req.body.password === user.password) {
            valid = true;
            await pool.execute('UPDATE rd_users SET password = ? WHERE id = ?', [
                await bcrypt.hash(req.body.password, 10),
                user.id
            ]);
        }
        if (!valid) return res.status(401).json({ success: false, message: 'Invalid email or password' });
        if (!process.env.JWT_SECRET) {
            return res.status(503).json({ success: false, message: 'Authentication is not configured.' });
        }
        const token = jwt.sign(
            { sub: String(user.id), email: user.email, role: 'user' },
            process.env.JWT_SECRET,
            { expiresIn: '24h' }
        );
        res.json({ success: true, token, user: publicUser(user) });
    } catch (error) {
        console.error('Login error:', error);
        res.status(500).json({ success: false, message: 'Login failed' });
    }
});

app.post('/reset-password', async (req, res) => {
    const { email, oldPassword, newPassword } = req.body || {};
    if (!validEmail(email) || !oldPassword || !newPassword) {
        return res.status(400).json({ success: false, message: 'Email, old password, and new password are required.' });
    }
    if (!isStrongPassword(newPassword)) {
        return res.status(400).json({
            success: false,
            message: 'New password must be at least 8 characters and include uppercase, lowercase, number, and special character.'
        });
    }
    if (oldPassword === newPassword) {
        return res.status(400).json({ success: false, message: 'New password must be different from old password.' });
    }
    const user = await findUserByEmail(email);
    if (!user) return res.status(400).json({ success: false, message: 'Invalid old password.' });
    let valid = await bcrypt.compare(oldPassword, user.password);
    if (!valid && oldPassword === user.password) valid = true;
    if (!valid) return res.status(400).json({ success: false, message: 'Invalid old password.' });
    await pool.execute('UPDATE rd_users SET password = ? WHERE id = ?', [
        await bcrypt.hash(newPassword, 10),
        user.id
    ]);
    res.json({ success: true, message: 'Password reset successfully' });
});

app.post('/forgot-password', async (req, res) => {
    const email = normalizeEmail(req.body.email);
    if (!email) return res.status(400).json({ success: false, message: 'Email is required.' });
    const user = await findUserByEmail(email);
    if (user) {
        const token = crypto.randomBytes(32).toString('hex');
        resetTokens.set(token, { userId: user.id, email, expiry: Date.now() + 15 * 60 * 1000 });
        const transporter = getEmailTransporter();
        if (transporter) {
            transporter.sendMail({
                from: process.env.GMAIL_USER || 'Rakthdhanhelpdesk@gmail.com',
                to: email,
                subject: 'Rakthdhan - Password Reset Request',
                html: `<p>Hello ${user.firstName || ''},</p><p>Reset your password using token: <strong>${token}</strong></p><p>This token expires in 15 minutes.</p>`
            }).catch(error => console.error('Password reset email failed:', error.message));
        }
    }
    res.json({ success: true, message: 'If the email exists, a reset link has been sent.' });
});

app.post('/reset-password-token', async (req, res) => {
    const { token, newPassword } = req.body || {};
    if (!token || !newPassword) return res.status(400).json({ success: false, message: 'Token and new password are required.' });
    if (!isStrongPassword(newPassword)) {
        return res.status(400).json({
            success: false,
            message: 'Password must be at least 8 characters and include uppercase, lowercase, number, and special character.'
        });
    }
    const tokenData = resetTokens.get(token);
    if (!tokenData || Date.now() > tokenData.expiry) {
        resetTokens.delete(token);
        return res.status(400).json({ success: false, message: 'Invalid or expired reset token.' });
    }
    await pool.execute('UPDATE rd_users SET password = ? WHERE id = ?', [
        await bcrypt.hash(newPassword, 10),
        tokenData.userId
    ]);
    resetTokens.delete(token);
    res.json({ success: true, message: 'Password reset successfully' });
});

app.get('/user/:email', requireUser, async (req, res) => {
    if (normalizeEmail(req.params.email) !== normalizeEmail(req.auth.email)) {
        return res.status(403).json({ success: false, message: 'Access denied.' });
    }
    const user = await findUserByEmail(req.params.email);
    if (!user || String(user.id) !== String(req.auth.sub)) {
        return res.status(404).json({ success: false, message: 'User not found.' });
    }
    res.json(publicUser(user));
});

app.get('/users', requireAdmin, async (req, res) => {
    const [users] = await pool.query('SELECT * FROM rd_users ORDER BY createdAt DESC');
    res.json({ success: true, users: users.map(publicUser) });
});

function validateBloodRequest(body) {
    const bloodGroup = String(body?.bloodGroup || body?.blood_type || '').toUpperCase();
    const unitsNeeded = Number(body?.unitsNeeded ?? body?.quantity);
    const urgency = String(body?.urgency || '').trim().toLowerCase();
    if (!VALID_BLOOD_GROUPS.has(bloodGroup)) return 'A valid blood group is required.';
    if (!Number.isInteger(unitsNeeded) || unitsNeeded < 1 || unitsNeeded > 100) {
        return 'Units needed must be a whole number between 1 and 100.';
    }
    if (urgency && !['low', 'normal', 'medium', 'high', 'urgent', 'critical'].includes(urgency)) {
        return 'Invalid urgency level.';
    }
    if (body?.email && !validEmail(body.email)) return 'A valid contact email is required.';
    if (String(body?.hospital || '').length > 255 || String(body?.patientName || '').length > 255) {
        return 'Hospital and patient names must be 255 characters or fewer.';
    }
    if (String(body?.requesterName || '').length > 255 || String(body?.phone || '').length > 32 ||
        String(body?.userPhone || '').length > 32) {
        return 'Requester name or phone number exceeds the allowed length.';
    }
    return null;
}

async function insertBloodRequest(body, user = null) {
    const requesterName = user
        ? `${user.firstName || ''} ${user.lastName || ''}`.trim()
        : body.requesterName;
    const bloodGroup = String(body.bloodGroup || body.blood_type).toUpperCase();
    const unitsNeeded = Number(body.unitsNeeded ?? body.quantity);
    const medicalCondition = body.medicalCondition || body.reason;
    const location = body.location || [body.city, body.state].filter(Boolean).join(', ');
    const [result] = await pool.execute(
        `INSERT INTO rd_blood_requests
            (requesterName, patientName, bloodGroup, unitsNeeded, hospital, address, state, city,
             location, urgency, medicalCondition, phone, userPhone, email, status, createdAt)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
            requesterName || null,
            body.patientName || requesterName || null,
            bloodGroup || null,
            unitsNeeded || null,
            body.hospital || null,
            body.address || '',
            body.state || null,
            body.city || null,
            location || null,
            body.urgency || null,
            medicalCondition || null,
            normalizePhoneNumber(body.phone || user?.phone) || null,
            normalizePhoneNumber(body.userPhone || user?.phone) || null,
            normalizeEmail(body.email || user?.email) || null,
            'pending',
            new Date()
        ]
    );
    return result.insertId;
}

app.post('/blood-requests', async (req, res) => {
    try {
        const validationError = validateBloodRequest(req.body);
        if (validationError) return res.status(400).json({ success: false, message: validationError });
        await insertBloodRequest(req.body);
        res.json({ success: true });
    } catch (error) {
        console.error('Blood request creation failed:', error);
        res.status(500).json({ success: false, message: 'Failed to save request' });
    }
});

app.post('/request', requireUser, async (req, res) => {
    const user = await findUserByEmail(req.auth.email);
    if (!user || String(user.id) !== String(req.auth.sub)) {
        return res.status(401).json({ success: false, message: 'User session is no longer valid.' });
    }
    const validationError = validateBloodRequest(req.body);
    if (validationError) return res.status(400).json({ success: false, message: validationError });
    await insertBloodRequest(req.body, user);
    res.json({ success: true });
});

app.get('/test-donations', (req, res) => {
    res.json({ success: true, message: 'Server is running with MySQL donations support' });
});

app.get('/requests/:email', requireUser, async (req, res) => {
    if (normalizeEmail(req.params.email) !== normalizeEmail(req.auth.email)) {
        return res.status(403).json({ success: false, message: 'Access denied.' });
    }
    const [requests] = await pool.execute(
        'SELECT * FROM rd_blood_requests WHERE email = ? ORDER BY createdAt DESC',
        [normalizeEmail(req.params.email)]
    );
    res.json({ success: true, requests: requests.map(mapRequestForClient) });
});

// CHANGED: simpler queries that also work on TiDB
app.get('/requests', requireAdmin, async (req, res) => {
    try {
        const conditions = [];
        const params = [];
        for (const field of ['status', 'bloodGroup', 'state', 'city']) {
            if (req.query[field] === undefined || req.query[field] === '') continue;
            const value = String(req.query[field]).trim();
            if (value.length > 100) return res.status(400).json({ success: false, message: `Invalid ${field} filter.` });
            if (field === 'status' && !VALID_REQUEST_STATUSES.has(value)) {
                return res.status(400).json({ success: false, message: 'Invalid status filter.' });
            }
            conditions.push(`\`${field}\` = ?`);
            params.push(value);
        }
        const requestedLimit = Number(req.query.limit || 100);
        if (!Number.isInteger(requestedLimit) || requestedLimit < 1) {
            return res.status(400).json({ success: false, message: 'Limit must be a positive integer.' });
        }
        const limit = Math.min(requestedLimit, 500);

        const [requests] = await pool.query(
            `SELECT * FROM rd_blood_requests
             ${conditions.length ? `WHERE ${conditions.join(' AND ')}` : ''}
             ORDER BY updatedAt DESC
             LIMIT ${limit}`,
            params
        );

        const donationsByRequest = new Map();
        if (requests.length) {
            const [donations] = await pool.query(
                `SELECT d.request_db_id, d.donorEmail, d.unitsDonated, d.donationDate,
                        u.firstName, u.lastName
                 FROM rd_donations d
                 LEFT JOIN rd_users u ON u.id = d.donor_user_id
                 WHERE d.request_db_id IN (?)`,
                [requests.map(r => r.id)]
            );
            for (const d of donations) {
                if (!donationsByRequest.has(d.request_db_id)) donationsByRequest.set(d.request_db_id, []);
                const name = `${d.firstName || ''} ${d.lastName || ''}`.trim();
                donationsByRequest.get(d.request_db_id).push({
                    donorName: name || d.donorEmail,
                    donorEmail: d.donorEmail,
                    unitsDonated: d.unitsDonated,
                    donationDate: d.donationDate
                });
            }
        }

        res.json(requests.map(row => ({
            ...mapRequestForClient(row),
            donations: donationsByRequest.get(row.id) || []
        })));
    } catch (error) {
        console.error('Loading requests failed:', error);
        res.status(500).json({ success: false, message: 'Failed to load requests' });
    }
});

app.get('/request/:id', requireAdmin, async (req, res) => {
    const request = await findRequestById(req.params.id);
    if (!request) return res.status(404).json({ success: false, message: 'Request not found' });
    res.json({ success: true, request: mapRequestForClient(request) });
});

app.get('/requests-stats', requireAdmin, async (req, res) => {
    const [rows] = await pool.query(
        `SELECT bloodGroup AS blood_type, COUNT(*) AS total,
                SUM(status = 'pending') AS pending,
                SUM(status = 'completed') AS fulfilled,
                COUNT(*) AS count
         FROM rd_blood_requests GROUP BY bloodGroup ORDER BY count DESC`
    );
    res.json(rows.map(row => ({
        blood_type: row.blood_type || 'Unknown',
        total: Number(row.total),
        pending: Number(row.pending || 0),
        fulfilled: Number(row.fulfilled || 0),
        count: Number(row.count)
    })));
});

// CHANGED: pool.query with a fixed LIMIT instead of a LIMIT parameter
app.get('/admin/requests', requireAdmin, async (req, res) => {
    try {
        const conditions = [];
        const params = [];
        for (const field of ['status', 'bloodGroup', 'state', 'city']) {
            if (req.query[field] === undefined || req.query[field] === '') continue;
            const value = String(req.query[field]).trim();
            if (field === 'status' && !VALID_REQUEST_STATUSES.has(value)) {
                return res.status(400).json({ success: false, message: 'Invalid status filter.' });
            }
            if (value.length > 100) return res.status(400).json({ success: false, message: `Invalid ${field} filter.` });
            conditions.push(`\`${field}\` = ?`);
            params.push(value);
        }
        const requestedLimit = Number(req.query.limit || 100);
        if (!Number.isInteger(requestedLimit) || requestedLimit < 1) {
            return res.status(400).json({ success: false, message: 'Limit must be a positive integer.' });
        }
        const limit = Math.min(requestedLimit, 500);
        const [requests] = await pool.query(
            `SELECT * FROM rd_blood_requests
             ${conditions.length ? `WHERE ${conditions.join(' AND ')}` : ''}
             ORDER BY updatedAt DESC LIMIT ${limit}`,
            params
        );
        res.json({ success: true, requests: requests.map(mapRequestForClient) });
    } catch (error) {
        console.error('Loading admin requests failed:', error);
        res.status(500).json({ success: false, message: 'Failed to load requests' });
    }
});

app.get('/admin/stats', requireAdmin, async (req, res) => {
    const [[requestCounts]] = await pool.query(
        `SELECT COUNT(*) AS total,
                SUM(status = 'pending') AS pending,
                SUM(status = 'approved') AS approved,
                SUM(status IN ('pending', 'approved', 'assigned')) AS activeRequests
         FROM rd_blood_requests`
    );
    const [[donorCount]] = await pool.query('SELECT COUNT(*) AS activeDonors FROM rd_users');
    res.json({
        success: true,
        stats: {
            total: requestCounts.total,
            pending: requestCounts.pending || 0,
            approved: requestCounts.approved || 0,
            activeDonors: donorCount.activeDonors
        },
        totalDonors: Number(donorCount.activeDonors),
        activeRequests: Number(requestCounts.activeRequests || 0),
        pendingApprovals: Number(requestCounts.pending || 0),
        approvedRequests: Number(requestCounts.approved || 0)
    });
});

app.get('/admin/analytics', requireAdmin, async (req, res) => {
    const [rows] = await pool.query(
        `SELECT blood AS blood, COUNT(*) AS count
         FROM rd_users WHERE blood IS NOT NULL AND blood <> ''
         GROUP BY blood ORDER BY count DESC`
    );
    res.json({ success: true, bloodGroups: rows });
});

app.get('/blood-demand-prediction', async (req, res) => {
    const [rows] = await pool.query(
        `SELECT state, bloodGroup, COUNT(*) AS count
         FROM rd_blood_requests
         GROUP BY state, bloodGroup
         ORDER BY count DESC LIMIT 5`
    );
    res.json({
        success: true,
        demand: rows.map(row => ({
            country: mapStateToCountry(row.state),
            state: row.state || 'Unknown',
            bloodGroup: row.bloodGroup || 'Unknown',
            count: row.count
        }))
    });
});

app.put('/request/:id/status', requireAdmin, async (req, res) => {
    const status = String(req.body.status || '').trim();
    if (!VALID_REQUEST_STATUSES.has(status)) {
        return res.status(400).json({ success: false, message: 'A valid request status is required.' });
    }
    const request = await findRequestById(req.params.id);
    if (!request) return res.status(404).json({ success: false, message: 'Request not found' });
    const connection = await pool.getConnection();
    try {
        await connection.beginTransaction();
        await connection.execute('UPDATE rd_blood_requests SET status = ? WHERE id = ?', [status, request.id]);
        await connection.commit();
        res.json({ success: true });
    } catch (error) {
        await connection.rollback();
        throw error;
    } finally {
        connection.release();
    }
});

app.put('/admin/requests/:id/approve', requireAdmin, async (req, res) => {
    const request = await findRequestById(req.params.id);
    if (!request) return res.status(404).json({ success: false, message: 'Request not found' });
    await pool.execute(
        `UPDATE rd_blood_requests
         SET status = 'approved', approvedBy = ?, approvedAt = ?
         WHERE id = ?`,
        [req.body.approvedBy || null, req.body.approvedAt ? new Date(req.body.approvedAt) : new Date(), request.id]
    );
    res.json({ success: true, message: 'Request approved successfully' });
});

app.put('/admin/requests/:id/reject', requireAdmin, async (req, res) => {
    const request = await findRequestById(req.params.id);
    if (!request) return res.status(404).json({ success: false, message: 'Request not found' });
    await pool.execute(
        `UPDATE rd_blood_requests
         SET status = 'cancelled', rejectedBy = ?, rejectionReason = ?, rejectedAt = ?
         WHERE id = ?`,
        [
            req.body.rejectedBy || null,
            req.body.rejectionReason || null,
            req.body.rejectedAt ? new Date(req.body.rejectedAt) : new Date(),
            request.id
        ]
    );
    res.json({ success: true, message: 'Request rejected successfully' });
});

app.put('/admin/users/:email/change-password', requireAdmin, async (req, res) => {
    const email = normalizeEmail(req.params.email);
    if (!isStrongPassword(req.body?.newPassword)) {
        return res.status(400).json({
            success: false,
            message: 'Password must be at least 8 characters and include uppercase, lowercase, number, and special character.'
        });
    }
    const user = await findUserByEmail(email);
    if (!user) return res.status(400).json({ success: false, message: 'User not found' });
    await pool.execute('UPDATE rd_users SET password = ? WHERE id = ?', [
        await bcrypt.hash(req.body.newPassword, 10),
        user.id
    ]);
    res.json({ success: true, message: `Password changed successfully for ${email}` });
});

app.get('/admin/users/full', requireAdmin, async (req, res) => {
    const [users] = await pool.query('SELECT * FROM rd_users ORDER BY createdAt DESC');
    res.json({ success: true, users: users.map(publicUser) });
});

app.post('/donations', requireAdmin, async (req, res) => {
    const { requestId, donorEmail, unitsDonated, donationDate } = req.body;
    const units = Number(unitsDonated);
    const date = donationDate ? new Date(donationDate) : new Date();
    if (!requestId || !validEmail(donorEmail) || !Number.isInteger(units) || units < 1 || units > 10 ||
        Number.isNaN(date.getTime()) || date.getTime() > Date.now()) {
        return res.status(400).json({ success: false, message: 'Valid request, donor, units, and donation date are required.' });
    }
    const connection = await pool.getConnection();
    try {
        await connection.beginTransaction();
        const request = await findRequestById(requestId, connection, true);
        const donor = await findUserByEmail(donorEmail, connection, true);
        if (!request) {
            await connection.rollback();
            return res.status(404).json({ success: false, message: 'Request not found.' });
        }
        if (!donor) {
            await connection.rollback();
            return res.status(404).json({ success: false, message: 'Donor not found.' });
        }
        if (['completed', 'cancelled'].includes(request.status)) {
            await connection.rollback();
            return res.status(409).json({ success: false, message: 'This request cannot accept another donation.' });
        }
        if (donor.blood !== request.bloodGroup) {
            await connection.rollback();
            return res.status(400).json({ success: false, message: 'Donor blood group does not match the request.' });
        }
        if (donor.lastDonation && new Date(donor.lastDonation).getTime() > Date.now() - 56 * 24 * 60 * 60 * 1000) {
            await connection.rollback();
            return res.status(409).json({ success: false, message: 'Donor is not yet eligible to donate again.' });
        }
        if (request.unitsNeeded) {
            const [[donated]] = await connection.execute(
                'SELECT COALESCE(SUM(unitsDonated), 0) AS total FROM rd_donations WHERE request_db_id = ?',
                [request.id]
            );
            if (Number(donated.total) + units > Number(request.unitsNeeded)) {
                await connection.rollback();
                return res.status(409).json({ success: false, message: 'Donation would exceed the request quantity.' });
            }
        }
        await connection.execute(
            `INSERT INTO rd_donations
                (requestId, request_db_id, donor_user_id, donorEmail, unitsDonated, donationDate)
             VALUES (?, ?, ?, ?, ?, ?)`,
            [
                String(requestId),
                request.id,
                donor.id,
                normalizeEmail(donorEmail),
                units,
                date
            ]
        );
        await connection.execute(
            "UPDATE rd_blood_requests SET status = 'assigned' WHERE id = ?",
            [request.id]
        );
        await connection.execute(
            'UPDATE rd_users SET totalDonations = totalDonations + 1, lastDonation = ? WHERE id = ?',
            [date, donor.id]
        );
        await connection.commit();
        res.json({ success: true });
    } catch (error) {
        await connection.rollback();
        if (error.code === 'ER_DUP_ENTRY') {
            return res.status(409).json({ success: false, message: 'This donor is already assigned to the request' });
        }
        console.error('Donation recording failed:', error);
        res.status(500).json({ success: false, message: 'Failed to record donation' });
    } finally {
        connection.release();
    }
});

app.put('/users/:email/donation', requireAdmin, async (req, res) => {
    const email = normalizeEmail(req.params.email);
    const [result] = await pool.execute(
        'UPDATE rd_users SET totalDonations = totalDonations + 1, lastDonation = NOW() WHERE email = ?',
        [email]
    );
    if (!result.affectedRows) return res.status(404).json({ success: false, message: 'User not found' });
    res.json({ success: true, user: publicUser(await findUserByEmail(email)) });
});

app.get('/users/eligible/:bloodType', requireAdmin, async (req, res) => {
    if (!VALID_BLOOD_GROUPS.has(req.params.bloodType)) {
        return res.status(400).json({ success: false, message: 'Invalid blood group.' });
    }
    const [users] = await pool.execute(
        `SELECT * FROM rd_users
         WHERE blood = ?
           AND (lastDonation IS NULL OR lastDonation <= DATE_SUB(NOW(), INTERVAL 56 DAY))
         ORDER BY lastDonation IS NOT NULL, lastDonation ASC, createdAt DESC`,
        [req.params.bloodType]
    );
    res.json(users.map(user => {
        const safeUser = publicUser(user);
        return {
            id: safeUser.id,
            firstName: safeUser.firstName,
            lastName: safeUser.lastName,
            email: safeUser.email,
            phone: safeUser.phone,
            blood: safeUser.blood
        };
    }));
});

const restrictedStaticFiles = new Set([
    'server.js',
    'database.js',
    'models.js',
    'package.json',
    'package-lock.json',
    'email-config.json',
    'migrate-mongodb-to-mysql.js',
    'migrate-legacy-mysql.js',
    'clear-database.js',
    'delete-all-data.js'
]);
app.use((req, res, next) => {
    const requestPath = req.path.toLowerCase();
    const filename = path.basename(requestPath);
    if (requestPath.startsWith('/node_modules/') || requestPath.startsWith('/test/') ||
        restrictedStaticFiles.has(filename)) {
        return res.sendStatus(404);
    }
    next();
});

app.use(express.static(__dirname, { extensions: ['html'], dotfiles: 'deny' }));

app.use((error, req, res, next) => {
    console.error('Unhandled request error:', error);
    if (res.headersSent) return next(error);
    res.status(500).json({ success: false, message: 'Internal server error' });
});

async function start() {
    if (!process.env.JWT_SECRET || !process.env.ADMIN_USERNAME || !process.env.ADMIN_PASSWORD) {
        throw new Error('Set JWT_SECRET, ADMIN_USERNAME, and ADMIN_PASSWORD in the local .env file.');
    }
    await initializeSchema();
    const [[row]] = await pool.query('SELECT DATABASE() AS databaseName');
    console.log(`MySQL connected: ${row.databaseName}`);
    return app.listen(PORT, () => console.log(`Server running on port ${PORT}`));
}

if (require.main === module) {
    start().catch(error => {
        console.error('MySQL startup failed:', error.message);
        process.exitCode = 1;
    });
}

module.exports = { app, start };
