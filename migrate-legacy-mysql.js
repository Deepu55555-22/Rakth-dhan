require('dotenv').config();

const { pool, initializeSchema } = require('./database');

async function getColumns(tableName) {
    const [rows] = await pool.execute(
        `SELECT COLUMN_NAME
         FROM INFORMATION_SCHEMA.COLUMNS
         WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ?`,
        [tableName]
    );
    return new Set(rows.map(row => row.COLUMN_NAME));
}

function requireColumns(tableName, columns, required) {
    const missing = required.filter(column => !columns.has(column));
    if (missing.length) {
        throw new Error(`Cannot migrate ${tableName}: missing columns ${missing.join(', ')}.`);
    }
}

async function migrateLegacyUsers(connection) {
    const columns = await getColumns('users');
    if (columns.size === 0) return 0;
    requireColumns('users', columns, [
        'firstName', 'lastName', 'email', 'phone', 'dateOfBirth', 'age', 'blood',
        'state', 'city', 'password', 'totalDonations', 'lastDonation', 'createdAt', 'updatedAt'
    ]);

    await connection.query(
        `INSERT IGNORE INTO rd_users
            (firstName, lastName, email, phone, dateOfBirth, age, blood, state, city, password,
             totalDonations, lastDonation, createdAt, updatedAt)
         SELECT firstName, lastName, LOWER(TRIM(email)), phone, dateOfBirth, age, blood, state, city, password,
                COALESCE(totalDonations, 0), lastDonation, COALESCE(createdAt, NOW()), COALESCE(updatedAt, NOW())
         FROM users`
    );

    const [[result]] = await connection.query(
        `SELECT COUNT(*) AS missing
         FROM users u LEFT JOIN rd_users r ON LOWER(TRIM(u.email)) = r.email
         WHERE r.id IS NULL`
    );
    if (result.missing) {
        throw new Error(`${result.missing} legacy users were not copied; resolve email conflicts and rerun.`);
    }
    return columns;
}

async function migrateLegacyRequests(connection) {
    const columns = await getColumns('requests');
    if (columns.size === 0) return 0;
    requireColumns('requests', columns, [
        'id', 'patient_name', 'blood_type', 'units', 'hospital_name', 'hospital_address', 'state',
        'city', 'contact_name', 'contact_phone', 'contact_email', 'urgency', 'reason', 'status', 'created_at'
    ]);

    await connection.query(
        `INSERT IGNORE INTO rd_blood_requests
            (legacyId, requesterName, patientName, bloodGroup, unitsNeeded, hospital, address, state, city,
             location, urgency, medicalCondition, phone, userPhone, email, status, createdAt, updatedAt)
         SELECT id, contact_name, patient_name, blood_type, units, hospital_name, hospital_address, state, city,
                NULLIF(CONCAT_WS(', ', NULLIF(city, ''), NULLIF(state, '')), ''),
                urgency, reason, contact_phone, contact_phone, LOWER(TRIM(contact_email)),
                COALESCE(status, 'pending'), COALESCE(created_at, NOW()), COALESCE(created_at, NOW())
         FROM requests`
    );

    const [[result]] = await connection.query(
        `SELECT COUNT(*) AS missing
         FROM requests old LEFT JOIN rd_blood_requests current ON current.legacyId = old.id
         WHERE current.id IS NULL`
    );
    if (result.missing) {
        throw new Error(`${result.missing} legacy requests were not copied; resolve ID conflicts and rerun.`);
    }
    return columns;
}

async function migrate() {
    await initializeSchema();
    const connection = await pool.getConnection();
    try {
        await connection.beginTransaction();
        await migrateLegacyUsers(connection);
        await migrateLegacyRequests(connection);
        await connection.commit();
    } catch (error) {
        await connection.rollback();
        throw error;
    } finally {
        connection.release();
    }

    const [[users]] = await pool.query('SELECT COUNT(*) AS count FROM rd_users');
    const [[requests]] = await pool.query('SELECT COUNT(*) AS count FROM rd_blood_requests');
    console.log(`Legacy MySQL import verified: ${users.count} app users, ${requests.count} app requests.`);
    console.log('Legacy tables were left unchanged; rerunning this import is safe.');
}

migrate()
    .catch(error => {
        console.error('Legacy MySQL migration failed:', error.message);
        process.exitCode = 1;
    })
    .finally(async () => {
        await pool.end();
    });
