# Donations Table Setup Guide

## Quick Setup (Copy & Paste)

### Step 1: Open MySQL Command Line or MySQL Workbench

### Step 2: Run the SQL commands below

```sql
-- Connect to the rakthdhan_requests database
USE rakthdhan_requests;

-- Create the donations table without foreign keys initially
-- (Foreign keys can cause issues with cross-database references)
CREATE TABLE IF NOT EXISTS donations (
    id INT PRIMARY KEY AUTO_INCREMENT,
    requestId INT NOT NULL,
    donorEmail VARCHAR(255) NOT NULL,
    unitsDonated INT NOT NULL,
    donationDate DATETIME NOT NULL,
    createdAt TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY unique_donation (requestId, donorEmail),
    INDEX idx_requestId (requestId),
    INDEX idx_donorEmail (donorEmail)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Verify it was created
SHOW TABLES LIKE 'donations';

-- Check structure
DESCRIBE donations;

-- Count records (should be 0 initially)
SELECT COUNT(*) as donation_count FROM donations;
```

### Step 3: Verify Success

You should see:
```
+-----------+
| Tables_in_rakthdhan_requests (donations) |
+-----------+
| donations |
+-----------+
```

### Step 4: Restart Backend Server

After creating the table, restart the backend:

```powershell
Get-Process -Name node -ErrorAction SilentlyContinue | Stop-Process -Force
cd "c:\Users\Pradeep\Desktop\rakthdhan\backend"
node server.js
```

### Step 5: Try Again

1. Go to admin blood requests page
2. Click "Assign Donor" on any completed request
3. Fill form and click "Complete Request"
4. Should now work without errors!

---

## Troubleshooting

If you still get errors:

1. **Check if donations table exists:**
   ```sql
   SELECT * FROM information_schema.tables WHERE table_schema = 'rakthdhan_requests' AND table_name = 'donations';
   ```

2. **Check database connection:** Make sure both MySQL and Node server are running

3. **View backend logs:** Look for "✅ Donation recorded" in the terminal where server.js is running

4. **Check MySQL logs:** Look for any syntax errors in MySQL error log
