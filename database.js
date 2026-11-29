require('dotenv').config();

const mysql = require('mysql2/promise');

const mysqlConfig = {
    host: process.env.MYSQL_HOST || '127.0.0.1',
    port: Number(process.env.MYSQL_PORT || 3306),
    user: process.env.MYSQL_USER || 'root',
    password: process.env.MYSQL_PASSWORD || '',
     database: process.env.MYSQL_DATABASE || 'rakthdhan',
    ssl: process.env.MYSQL_SSL === 'true'
        ? { minVersion: 'TLSv1.2', rejectUnauthorized: true }
        : undefined
};

const pool = mysql.createPool({
    ...mysqlConfig,
    waitForConnections: true,
    connectionLimit: 10,
    queueLimit: 0,
    dateStrings: false
});

async function initializeSchema() {
    const statements = [
        `CREATE TABLE IF NOT EXISTS rd_users (
            id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
            source_id VARCHAR(24) NULL UNIQUE,
            firstName VARCHAR(100) NULL,
            lastName VARCHAR(100) NULL,
            email VARCHAR(255) NOT NULL UNIQUE,
            phone VARCHAR(32) NULL,
            dateOfBirth DATE NULL,
            age SMALLINT NULL,
            blood VARCHAR(8) NULL,
            state VARCHAR(100) NULL,
            city VARCHAR(100) NULL,
            password VARCHAR(255) NOT NULL,
            totalDonations INT NOT NULL DEFAULT 0,
            lastDonation DATETIME NULL,
            createdAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
            updatedAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
        `CREATE TABLE IF NOT EXISTS rd_blood_requests (
            id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
            source_id VARCHAR(24) NULL UNIQUE,
            legacyId BIGINT NULL UNIQUE,
            requesterName VARCHAR(255) NULL,
            patientName VARCHAR(255) NULL,
            bloodGroup VARCHAR(8) NULL,
            unitsNeeded INT NULL,
            hospital VARCHAR(255) NULL,
            address TEXT NULL,
            state VARCHAR(100) NULL,
            city VARCHAR(100) NULL,
            location VARCHAR(255) NULL,
            urgency VARCHAR(32) NULL,
            medicalCondition TEXT NULL,
            phone VARCHAR(32) NULL,
            userPhone VARCHAR(32) NULL,
            email VARCHAR(255) NULL,
            status VARCHAR(32) NOT NULL DEFAULT 'pending',
            approvedBy VARCHAR(255) NULL,
            approvedAt DATETIME NULL,
            rejectedBy VARCHAR(255) NULL,
            rejectionReason TEXT NULL,
            rejectedAt DATETIME NULL,
            createdAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
            updatedAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
            INDEX idx_rd_requests_status (status),
            INDEX idx_rd_requests_email (email),
            INDEX idx_rd_requests_blood_state (bloodGroup, state)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
        `CREATE TABLE IF NOT EXISTS rd_donations (
            id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
            source_id VARCHAR(24) NULL UNIQUE,
            requestId VARCHAR(64) NOT NULL,
            request_db_id BIGINT UNSIGNED NULL,
            donor_user_id BIGINT UNSIGNED NULL,
            donorEmail VARCHAR(255) NOT NULL,
            unitsDonated INT NOT NULL,
            donationDate DATETIME NOT NULL,
            createdAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
            UNIQUE KEY unique_rd_donation (requestId, donorEmail),
            INDEX idx_rd_donations_donor (donorEmail),
            INDEX idx_rd_donations_request_db_id (request_db_id),
            INDEX idx_rd_donations_donor_user_id (donor_user_id)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`
    ];

    for (const statement of statements) {
        await pool.query(statement);
    }

    const [columns] = await pool.query(
        `SELECT COLUMN_NAME
         FROM INFORMATION_SCHEMA.COLUMNS
         WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'rd_donations'`
    );
    const existingColumns = new Set(columns.map(column => column.COLUMN_NAME));
    if (!existingColumns.has('request_db_id')) {
        await pool.query('ALTER TABLE rd_donations ADD COLUMN request_db_id BIGINT UNSIGNED NULL');
    }
    if (!existingColumns.has('donor_user_id')) {
        await pool.query('ALTER TABLE rd_donations ADD COLUMN donor_user_id BIGINT UNSIGNED NULL');
    }

    const [indexes] = await pool.query('SHOW INDEX FROM rd_donations');
    const existingIndexes = new Set(indexes.map(index => index.Key_name));
    if (!existingIndexes.has('idx_rd_donations_request_db_id')) {
        await pool.query('ALTER TABLE rd_donations ADD INDEX idx_rd_donations_request_db_id (request_db_id)');
    }
    if (!existingIndexes.has('idx_rd_donations_donor_user_id')) {
        await pool.query('ALTER TABLE rd_donations ADD INDEX idx_rd_donations_donor_user_id (donor_user_id)');
    }

    await pool.query(
        `UPDATE rd_donations d
         JOIN rd_blood_requests r
           ON d.request_db_id IS NULL
          AND (
               d.requestId COLLATE utf8mb4_0900_ai_ci = CAST(r.id AS CHAR) COLLATE utf8mb4_0900_ai_ci
               OR (r.legacyId IS NOT NULL AND
                   d.requestId COLLATE utf8mb4_0900_ai_ci = CAST(r.legacyId AS CHAR) COLLATE utf8mb4_0900_ai_ci)
               OR (r.source_id IS NOT NULL AND
                   d.requestId COLLATE utf8mb4_0900_ai_ci = r.source_id COLLATE utf8mb4_0900_ai_ci)
          )
         SET d.request_db_id = r.id`
    );
    await pool.query(
        `UPDATE rd_donations d
         JOIN rd_users u
           ON LOWER(d.donorEmail) COLLATE utf8mb4_0900_ai_ci =
              LOWER(u.email) COLLATE utf8mb4_0900_ai_ci
         SET d.donor_user_id = u.id
         WHERE d.donor_user_id IS NULL`
    );

    const [constraints] = await pool.query(
        `SELECT CONSTRAINT_NAME
         FROM INFORMATION_SCHEMA.REFERENTIAL_CONSTRAINTS
         WHERE CONSTRAINT_SCHEMA = DATABASE() AND TABLE_NAME = 'rd_donations'`
    );
    const existingConstraints = new Set(constraints.map(constraint => constraint.CONSTRAINT_NAME));
    if (!existingConstraints.has('fk_rd_donations_request')) {
        await pool.query(
            `ALTER TABLE rd_donations
             ADD CONSTRAINT fk_rd_donations_request
             FOREIGN KEY (request_db_id) REFERENCES rd_blood_requests(id)
             ON UPDATE CASCADE ON DELETE RESTRICT`
        );
    }
    if (!existingConstraints.has('fk_rd_donations_donor')) {
        await pool.query(
            `ALTER TABLE rd_donations
             ADD CONSTRAINT fk_rd_donations_donor
             FOREIGN KEY (donor_user_id) REFERENCES rd_users(id)
             ON UPDATE CASCADE ON DELETE RESTRICT`
        );
    }
}

module.exports = { pool, mysqlConfig, initializeSchema };
