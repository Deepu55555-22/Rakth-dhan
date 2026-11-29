    # Blood Request System - Complete Implementation Guide

    ## Overview
    A complete blood request system for Rakthdhan with user blood request submission, admin dashboard management, and real-time status tracking.

    ---

    ## 🔧 Setup Instructions

    ### Step 1: Create MySQL Table

    Login to MySQL and run this command:

    ```sql
    CREATE TABLE blood_requests (
        id INT PRIMARY KEY AUTO_INCREMENT,
        email VARCHAR(255) NOT NULL,
        blood_type VARCHAR(10) NOT NULL,
        quantity INT NOT NULL,
        state VARCHAR(100) NOT NULL,
        city VARCHAR(100) NOT NULL,
        hospital VARCHAR(255) NOT NULL,
        urgency VARCHAR(50) NOT NULL,
        reason TEXT,
        status VARCHAR(50) DEFAULT 'pending',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (email) REFERENCES users(email)
    );
    ```

    **Verify table creation:**
    ```sql
    DESCRIBE blood_requests;
    ```

    ---

    ### Step 2: Backend API Setup

    **File:** `c:\Users\Pradeep\Desktop\rakthdhan\backend\server.js`

    ✅ Backend routes have been added with the following endpoints:

    #### API Endpoints

    1. **POST /request** - Submit a new blood request
    ```javascript
    Body: {
        email: "user@example.com",
        blood_type: "O+",
        quantity: 2,
        state: "Andhra Pradesh",
        city: "Hyderabad",
        hospital: "Apollo Hospital",
        urgency: "high",
        reason: "Surgery"
    }
    Response: { success: true, requestId: 123 }
    ```

    2. **GET /requests** - Get all blood requests (Admin)
    ```javascript
    Response: {
        success: true,
        requests: [
            {
                id: 1,
                email: "user@example.com",
                blood_type: "O+",
                quantity: 2,
                state: "Andhra Pradesh",
                city: "Hyderabad",
                hospital: "Apollo Hospital",
                urgency: "high",
                reason: "Surgery",
                status: "pending",
                created_at: "2026-04-03T10:30:00.000Z"
            }
        ]
    }
    ```

    3. **GET /requests/:email** - Get user's specific requests
    ```javascript
    URL: http://localhost:5000/requests/user@example.com
    Response: { success: true, requests: [...] }
    ```

    4. **PUT /request/:id/status** - Update request status (Admin Only)
    ```javascript
    URL: http://localhost:5000/request/1/status
    Body: { status: "fulfilled" }
    Response: { success: true }
    ```

    5. **GET /requests-stats** - Get statistics by blood type
    ```javascript
    Response: {
        success: true,
        stats: [
            {
                blood_type: "O+",
                total: 5,
                pending: 2,
                fulfilled: 3
            }
        ]
    }
    ```

    ---

    ### Step 3: Frontend Files

    #### User Request Form
    **File:** `request.html` (Updated with new form)
    - User needs to be logged in
    - Form fields: blood_type, quantity, state, city, hospital, urgency, reason
    - Submit button calls `/request` endpoint
    - Displays user's previous requests below form
    - Requires `request.js` script

    #### User Request JavaScript
    **File:** `request.js`
    ```javascript
    // Functions:
    - submitBloodRequest(event) - Form submission handler
    - loadUserRequests() - Load and display user's requests
    - showMessage(message, type) - Show success/error messages
    ```

    #### Admin Dashboard Pages

    **File:** `admin-blood-requests.html`
    - View all blood requests from all users
    - See request statistics by blood type
    - Update request status (pending → fulfilled → cancelled)
    - Responsive design for mobile/tablet

    **File:** `admin-requests.js`
    ```javascript
    // Functions:
    - loadAllRequests() - Load all blood requests
    - displayAllRequests(requests) - Render requests in table
    - updateRequestStatus(selectElement) - Update status via dropdown
    - loadRequestStatistics() - Calculate and display stats
    ```

    ---

    ## 🚀 How to Use

    ### For Users (Logged In)

    1. Navigate to **Request Blood** (`request.html`)
    2. Fill in the form with:
    - Blood type needed
    - Quantity (units)
    - Location (state, city)
    - Hospital name
    - Urgency level
    - Reason for request
    3. Click **Submit Blood Request**
    4. View status of your requests below the form
    5. Admin will update status as donors are found

    ### For Admin

    1. Navigate to **Blood Requests Management** (`admin-blood-requests.html`)
    2. View all statistics by blood type (total, pending, fulfilled)
    3. Scroll through all blood requests
    4. For each request:
    - See: email, blood type, quantity, urgency, location, reason
    - Update status using dropdown
    - Options: Pending → Fulfilled → Cancelled
    5. Click **Back to Admin** to return to main admin panel

    ---

    ## 📊 Database Schema

    ```
    blood_requests Table:
    ├── id (INT, Primary Key, Auto-increment)
    ├── email (VARCHAR 255, Foreign Key → users.email)
    ├── blood_type (VARCHAR 10, e.g., "O+", "A-", "B+", "AB-")
    ├── quantity (INT, number of units needed)
    ├── state (VARCHAR 100)
    ├── city (VARCHAR 100)
    ├── hospital (VARCHAR 255, hospital/clinic name)
    ├── urgency (VARCHAR 50, "low", "medium", "high", "critical")
    ├── reason (TEXT, reason for blood request)
    ├── status (VARCHAR 50, "pending", "fulfilled", "cancelled")
    └── created_at (TIMESTAMP, auto-set on creation)
    ```

    ---

    ## 🔄 Workflow

    ```
    User Flow:
    ┌─────────────┐
    │  User Login │
    └──────┬──────┘
        │
        ├─→ Navigate to request.html
        │
        ├─→ Fill form & Submit
        │
        ├─→ POST /request (email, blood_type, quantity, etc.)
        │
        ├─→ Backend: INSERT into blood_requests table
        │
        ├─→ Frontend: Show success message
        │
        └─→ GET /requests/:email to load user's requests

    Admin Flow:
    ┌──────────────────┐
    │  Admin Login     │
    └──────┬───────────┘
        │
        ├─→ Navigate to admin-blood-requests.html
        │
        ├─→ GET /requests to load all requests
        │
        ├─→ GET /requests-stats for statistics
        │
        ├─→ For each request: See details & status dropdown
        │
        ├─→ Select new status from dropdown
        │
        ├─→ PUT /request/:id/status to update
        │
        └─→ Page refreshes to show updated status
    ```

    ---

    ## 🧪 Testing the System

    ### Test Case 1: Submit a Blood Request (User)

    ```bash
    # 1. Ensure you're logged in (localStorage should have userSession)
    # 2. Go to http://localhost:3000/request.html  # or your frontend URL
    # 3. Fill in form with test data:
    #    - Blood Type: O+
    #    - Quantity: 2
    #    - State: Andhra Pradesh
    #    - City: Hyderabad
    #    - Hospital: Test Hospital
    #    - Urgency: High
    #    - Reason: For testing
    # 4. Click Submit
    # 5. Should see: "✓ Blood request submitted successfully!"
    # 6. Your request should appear below the form
    ```

    ### Test Case 2: View All Requests (Admin)

    ```bash
    # 1. Go to admin-blood-requests.html
    # 2. Should see statistics section showing blood type breakdown
    # 3. Should see all requests from database with:
    #    - User email
    #    - Blood type / quantity
    #    - Hospital location
    #    - Urgency level
    #    - Current status
    # 4. Click any status dropdown and select new status
    # 5. Should update and refresh list
    ```

    ### Using cURL to Test API Directly

    ```bash
    # Submit request
    curl -X POST http://localhost:5000/request \
    -H "Content-Type: application/json" \
    -d '{
        "email": "user@example.com",
        "blood_type": "O+",
        "quantity": 2,
        "state": "AP",
        "city": "Hyderabad",
        "hospital": "Test Hospital",
        "urgency": "high",
        "reason": "Testing"
    }'

    # Get all requests
    curl http://localhost:5000/requests

    # Get user's requests
    curl http://localhost:5000/requests/user@example.com

    # Update request status
    curl -X PUT http://localhost:5000/request/1/status \
    -H "Content-Type: application/json" \
    -d '{"status": "fulfilled"}'

    # Get statistics
    curl http://localhost:5000/requests-stats
    ```

    ---

    ## 📝 Features Included

    ✅ **User Submission**
    - Logged-in users can submit blood requests
    - Form validation
    - Error handling
    - Success notifications

    ✅ **Data Storage**
    - Requests saved to MySQL database
    - Proper foreign key relationship with users table
    - Timestamps for tracking

    ✅ **Admin Dashboard**
    - View all requests from all users
    - Request statistics by blood type
    - Status management dropdown
    - Responsive design

    ✅ **API Integration**
    - CORS enabled backend
    - JSON request/response
    - Proper error handling
    - Status codes

    ✅ **User Experience**
    - Real-time request status updates
    - Load user's own requests on request.html
    - Clean, intuitive UI
    - Mobile responsive

    ---

    ## 🐛 Troubleshooting

    ### Issue: "Error: Could not connect to server"
    **Solution:** Ensure backend server is running:
    ```bash
    cd c:\Users\Pradeep\Desktop\rakthdhan\backend
    node server.js
    ```

    ### Issue: Requests not saving
    **Solution:** Check MySQL connection:
    ```bash
    mysql -u root -p
    USE rakthdhan;
    SHOW TABLES;
    DESCRIBE blood_requests;
    SELECT * FROM blood_requests;
    ```

    ### Issue: "Please login to submit a blood request"
    **Solution:** User must log in first:
    1. Go to login.html
    2. Log in with registered account
    3. Redirect should set localStorage["userSession"]
    4. Then go to request.html

    ### Issue: Admin cannot see requests
    **Solution:** 
    1. Check admin-blood-requests.html loads correctly
    2. Open browser console (F12) for errors
    3. Verify backend /requests endpoint works with cURL

    ---

    ## 🔐 Security Recommendations

    1. **Auth Headers:** Add authentication middleware for admin endpoints
    2. **Input Validation:** Validate all email, blood type, state/city
    3. **SQL Injection:** Use parameterized queries (already implemented)
    4. **CORS:** Restrict CORS to specific domains in production
    5. **Admin Check:** Add admin role verification before allowing status updates

    ---

    ## 📌 Integration with Existing System

    - Uses existing `users` table for email reference
    - Compatible with existing login system
    - Follows same backend/frontend structure
    - Uses same API_URL (http://localhost:5000)
    - localStorage["userSession"] for authentication

    ---

    ## 📄 Files Created/Modified

    ### Created:
    - ✅ `request.js` - User request form handler
    - ✅ `admin-requests.js` - Admin dashboard handler
    - ✅ `admin-blood-requests.html` - Admin dashboard page
    - ✅ `BLOOD_REQUEST_SETUP.md` - This guide

    ### Modified:
    - ✅ `server.js` - Added 5 new API endpoints

    ### Existing:
    - `request.html` - Updated to use new endpoints
    - `style.css` - Reused existing styles

    ---

    ## 🎯 Next Steps

    1. **Run SQL:** Execute the CREATE TABLE command in MySQL
    2. **Restart Backend:** `node server.js` 
    3. **Test User Flow:** Register → Login → Submit Request
    4. **Test Admin Flow:** Visit admin dashboard → Manage requests
    5. **Deploy:** Move to production with proper security

    ---

    ## 📞 Support

    For issues or questions, check:
    1. Browser Console (F12) for JavaScript errors
    2. Backend Console for server errors
    3. MySQL: Verify table and data exist
    4. Network Tab (F12): Check API calls and responses

