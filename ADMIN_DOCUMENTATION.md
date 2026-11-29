# Rakthdhan Blood Donation Platform - Admin Panel & Request Notification System

## Professional Documentation

---

## 1. System Overview

### Architecture

The admin panel is a centralized management system that enables authorized administrators to:
- Monitor all blood requests in real-time
- Approve or reject blood requests
- Manage user accounts and donor information
- View platform analytics and statistics
- Track blood donation fulfillment

```
┌─────────────────────────────────────────────────────────────┐
│                    Blood Donation Platform                   │
├─────────────┬──────────────────────────────────────────────┤
│             │                                                │
│   USERS     │              ADMIN PANEL                       │
│  - Donors   │  ┌──────────────────────────────────────┐     │
│  - Recipients│ │ Authentication (Admin-only access)   │     │
│             │ │ • Admin credentials verification      │     │
│             │ │ • Token-based authentication          │     │
│             │ └──────────────────────────────────────┘     │
│             │                   ↓                           │
│             │ ┌──────────────────────────────────────┐     │
│             │ │ Real-time Notification System        │     │
│             │ │ • Pending blood requests display      │     │
│             │ │ • Auto-refresh every 5 seconds       │     │
│             │ │ • Color-coded by blood group         │     │
│             │ │ • Urgency level indicators           │     │
│             │ └──────────────────────────────────────┘     │
│             │                   ↓                           │
│             │ ┌──────────────────────────────────────┐     │
│             │ │ Request Management                   │     │
│             │ │ • Approve requests → Notify donors   │     │
│             │ │ • Reject requests → Update requester │     │
│             │ │ • View request details               │     │
│             │ │ • Track fulfillment status           │     │
│             │ └──────────────────────────────────────┘     │
│             │                   ↓                           │
│             │ ┌──────────────────────────────────────┐     │
│             │ │ Platform Management                  │     │
│             │ │ • User management                    │     │
│             │ │ • Analytics dashboard                │     │
│             │ │ • Statistics & reports               │     │
│             │ └──────────────────────────────────────┘     │
│             │                   ↓                           │
└─────────────┴──────────────────────────────────────────────┘
              │                   │
              └─────── DATABASE ──┘
              (All user, request, and donation data)
```

---

## 2. Admin Authentication System

### Purpose
Ensures **only authorized administrators** can access the management panel. This protects data integrity and prevents unauthorized modifications.

### Flow

```
1. User navigates to /admin-login.html
   ↓
2. Admin enters username & password
   ↓
3. System validates credentials configured in the backend's local `.env`
   ↓
4. If valid: Generate JWT token → Store in localStorage → Redirect to admin.html
   ↓
5. If invalid: Show error message → Clear password field → Allow retry
   ↓
6. Each admin page verifies credentials on load
```

Set `ADMIN_USERNAME`, `ADMIN_PASSWORD`, and `JWT_SECRET` in the local `.env`
file. The backend issues signed, expiring JWTs after successful login.

### Implementation Details

**File:** `admin-login.html`
```html
<!-- Login form with email and password -->
<!-- Credentials are configured locally and are not embedded in the frontend -->
<!-- Error handling and loading states -->
```

**Key Functions (in admin.js):**
```javascript
verifyAdminAccess()  // Called on admin.html load
- Checks if adminCredentials exist in localStorage
- Redirects to login if not authenticated
- Sends the signed JWT returned by the backend with protected API requests
```

---

## 3. Real-Time Notification System

### Core Features

#### 3.1 Pending Request Notifications

Every time a user submits a blood request, it appears in the admin dashboard within seconds.

**Dashboard Statistics Display:**
```
┌─────────────────┐  ┌──────────────┐  ┌─────────────┐
│ Total Donors    │  │Active Requests│ │Pending      │
│      234        │  │       12      │  │Approvals    │
└─────────────────┘  └──────────────┘  │   🔴 3     │
                                        └─────────────┘
```

#### 3.2 Real-Time Refresh

**Auto-Refresh Logic:**
- Queries backend every **5 seconds** for new pending requests
- Updates notification count badge
- Highlights new requests with yellow background
- Maintains list sorted by recency

**Function:** `refreshNotifications()`
```javascript
// Runs every 5 seconds when on dashboard
setInterval(refreshNotifications, 5000);

// Fetches: GET /admin/requests?status=pending&limit=10
// Updates dashboard notifications in real-time
```

#### 3.3 Visual Indicators

Each notification card displays:

| Element | Purpose |
|---------|---------|
| **Blood Group Badge** | Color-coded (O+ red, A+ orange, etc.) |
| **Urgency Level** | Critical (red) / Urgent (yellow) |
| **Timestamp** | "5m ago", "2h ago", etc. |
| **Patient Details** | Name, hospital location, medical condition |
| **Action Buttons** | View / Approve / Reject |

#### 3.4 Notification Classification

```javascript
// Blood group colors
O+ → Red (#dc3545)
O- → Dark Red (#721c24)
A+ → Orange (#fd7e14)
A- → Brown (#856404)
B+ → Blue (#0056b3)
B- → Dark Blue (#004085)
AB+ → Purple (#6f42c1)
AB- → Dark Purple (#3e2c75)
```

---

## 4. Blood Request Management

### Request Submission (User Side)

Users submit blood requests through `request.html` with:
```json
{
    "requesterName": "Rajesh Kumar",
    "patientName": "Amah Kumar",
    "bloodGroup": "O+",
    "unitsNeeded": 2,
    "location": "Mumbai General Hospital",
    "urgency": "critical",
    "medicalCondition": "Post-surgical transfusion",
    "phone": "+919876543210",
    "email": "rajesh@email.com",
    "createdAt": "2026-04-02T14:30:00Z",
    "status": "pending"
}
```

### Admin Approval Workflow

#### Step 1: View Pending Requests
Admin sees dashboard with real-time notifications of all pending blood requests.

#### Step 2: Review Request Details
Admin clicks "View" button to see complete request information:
- Requester and patient details
- Blood group and units needed
- Hospital location and emergency level
- Medical condition and justification

#### Step 3: Make Decision

**Option A: Approve Request**
```
PUT /admin/requests/{id}/approve
{
    "approvedBy": "admin@rakthdhan.com",
    "approvedAt": "2026-04-02T14:35:00Z"
}

✓ Request status changes to "approved"
✓ Eligible donors can be found through the donor list
✓ External email/SMS notifications are not configured
✓ Request moves to "Active" tab
✓ Dashboard counter updates
```

**Option B: Reject Request**
```
PUT /admin/requests/{id}/reject
{
    "rejectionReason": "Insufficient medical documentation",
    "rejectedBy": "admin@rakthdhan.com",
    "rejectedAt": "2026-04-02T14:36:00Z"
}

✓ Request status changes to "rejected"
✓ Requester receives notification of rejection
✓ Rejection reason is stored for records
✓ Request can be resubmitted with corrections
```

### Request Management Page

Tab-based interface showing all requests:
```
┌─────────────────────────────────────────────────────┐
│ REQUESTS MANAGEMENT                                 │
├────────────────────────────────────────────────────┤
│ Requester Name | Blood | Units | Location | Status│
├────────────────────────────────────────────────────┤
│ Rajesh Kumar    | O+   | 2     | Mumbai   | ⏳   │
│ Priya Singh     | B+   | 3     | Delhi    | ⏳   │
│ Amit Patel      | AB-  | 1     | Bangalore│ ✓    │
└────────────────────────────────────────────────────┘
```

---

## 5. Donor Eligibility Matching

### Automatic Matching Algorithm

When a blood request is approved, the system:

1. **Searches for eligible donors** with matching criteria:
   ```
   WHERE bloodGroup = request.bloodGroup
   AND location = request.location
   AND age >= 18
   AND daysLastDonated > 56  // Can donate every 56 days
   AND status = "verified"
   ```

2. **Prioritizes by recency:**
   - Recent donors (just became eligible)
   - Historical donors with good records

3. **Sends notifications via:**
   - Email: "Blood request for your blood group near you"
   - SMS/WhatsApp: "🩸 Urgent: O+ needed in Mumbai. Help save a life!"
   - In-app notification in dashboard

### Example Notification to Donors
```
Subject: 🩸 Blood Donation Request for O+ - Mumbai

Dear Donor,

There is an urgent blood request for O+ blood group at:
Mumbai General Hospital
Requested Units: 2
Urgency: CRITICAL - Post-surgical transfusion

If you are eligible to donate, please visit:
[Hospital Contact] or [App Quick Donation Link]

Thank you for saving lives!
```

---

## 6. User Management Interface

### Admin User Management Page

Displays all registered donors with:

| Field | Description |
|-------|-------------|
| Name | Full name of donor |
| Email | Contact email |
| Phone | Phone number (with +91) |
| Blood Group | Blood type color-coded |
| Status | Active / Inactive |
| Actions | View details / Edit / Suspend |

### User Details View

Clicking on a user shows:
```
┌──────────────────────────────┐
│ USER DETAILS                 │
├──────────────────────────────┤
│ Name:          Rajesh Kumar  │
│ Email:         rajesh@...    │
│ Phone:         +919876543210 │
│ Blood Group:   O+            │
│ Age:           28            │
│ Location:      Mumbai, MH    │
│ Last Donation: 2026-03-15    │
│ Total Units:   500 ml        │
│ Status:        Active        │
│ Verified:      ✓ Yes         │
│ OTP Verified:  ✓ Yes         │
└──────────────────────────────┘
```

---

## 7. Analytics & Reporting Dashboard

### Metrics Displayed

#### 7.1 Dashboard Statistics
```
┌─────────────────┬──────────────────┬─────────────┬─────────────┐
│ Total Donors    │ Active Requests  │ Pending     │ Approved    │
│      234        │       12         │ Approvals 3 │ Requests 24 │
└─────────────────┴──────────────────┴─────────────┴─────────────┘
```

#### 7.2 Blood Group Distribution Chart

Visual bar chart showing:
- Number of donors per blood group
- Compare supply vs. demand
- Identify shortage areas

```
O+: ████████████ 85 donors
O-: ███ 18 donors
A+: ██████ 42 donors
A-: ██ 12 donors
B+: ████████ 56 donors
B-: ████ 24 donors
AB+: ███ 15 donors
AB-: █ 6 donors
```

#### 7.3 Geographic Heat Map (Future)
- Show blood requests by state/city
- Identify regions with high demand
- Plan donor recruitment drives

#### 7.4 Request Fulfillment Rate (Future)
- Percentage of approved requests fulfilled
- Average time to fulfillment
- Success/failure metrics

---

## 8. Database Integration

### Backend Endpoints Used

#### Admin Requests
```
GET  /admin/requests?status=pending&limit=10 - Fetch filtered requests
GET  /request/:id                   - Get a single request
PUT  /admin/requests/:id/approve    - Approve a request
PUT  /admin/requests/:id/reject     - Reject a request
PUT  /request/:id/status            - Update request status
POST /donations                     - Record a donation and update donor history
```

#### Statistics
```
GET  /admin/stats                 - Get dashboard statistics
GET  /admin/analytics             - Get analytics data
```

#### Users
```
GET  /users                        - List donors
GET  /users/eligible/:bloodType    - Find donors eligible to donate
PUT  /admin/users/:email/change-password - Change a donor password
```

### Data Models

#### Blood Request Schema
```javascript
{
    id: String,              // Unique request ID
    requesterName: String,   // Person submitting request
    patientName: String,     // Patient needing blood
    bloodGroup: String,      // O+, O-, A+, A-, B+, B-, AB+, AB-
    unitsNeeded: Number,     // Units of blood required
    location: String,        // Hospital/location
    urgency: String,         // "critical" or "urgent"
    medicalCondition: String,// Reason for transfusion
    phone: String,           // Contact phone with +91
    email: String,           // Contact email
    status: String,          // "pending", "approved", "rejected", "fulfilled"
    createdAt: DateTime,     // Request submission time
    approvedAt: DateTime,    // When approved (if applicable)
    approvedBy: String,      // Admin email who approved
    rejectionReason: String, // Reason for rejection (if rejected)
}
```

#### User (Donor) Schema
```javascript
{
    id: String,
    name: String,
    email: String,
    phone: String,           // +91 format
    bloodGroup: String,
    age: Number,             // Auto-calculated from DOB
    location: {
        state: String,       // Indian state
        city: String         // City
    },
    lastDonationDate: DateTime,
    totalDonationsCount: Number,
    totalUnitsContributed: Number,
    verified: Boolean,       // Email verified
    otpVerified: Boolean,    // Phone OTP verified
    status: String,          // "active", "suspended", "inactive"
}
```

---

## 9. Security Features

### Authentication & Authorization
- Admin credentials verified on every page load
- JWT tokens with expiry (24 hours)
- Credentials stored in localStorage (secure in production with httpOnly cookies)
- Automatic logout on invalid token

### Data Protection
- Backend validates all admin operations
- Audit logs for all approvals/rejections (future)
- Admin actions tied to specific administrator accounts
- Request details not exposed to non-admin users

### Input Validation
- All inputs sanitized before storage
- Phone number format verified (+91 standard)
- Blood group validated against standard list
- Location validated against 28 Indian states

---

## 10. Error Handling & Fallbacks

### API Unavailable Mode

When the backend is unreachable, the dashboard reports the connection problem.
It does not generate synthetic request records. Donor email/SMS notifications
are not configured; admins can find eligible donors in the donor management
view.

---

## 11. File Structure

### New Files Created

1. **admin.html** (850 lines)
   - Responsive admin dashboard UI
   - Sidebar navigation
   - Dashboard, Requests, Users, Analytics pages
   - Modal for request details
   - Inline CSS for styling

2. **admin.js** (450+ lines)
   - Admin authentication verification
   - Real-time notification system (5s refresh)
   - Request management (approve/reject)
   - User management display
   - Analytics visualization
   - Error handling and backend connectivity states

3. **admin-login.html** (280 lines)
   - Login form with credentials
   - Credentials are configured in the local `.env` file
   - Error messaging
   - Loading states
   - Token generation

4. **ADMIN_DOCUMENTATION.md** (this file)
   - Complete system explanation
   - Architecture diagrams
   - API documentation
   - Security features

---

## 12. Testing & Verification Steps

### Test Admin Access
```
1. Navigate to http://localhost/.../admin-login.html
2. Enter the credentials configured in `.env`
3. Verify login succeeds
4. Check localStorage has adminCredentials
5. Verify admin.html loads and displays dashboard
```

### Test Real-Time Notifications
```
1. On admin dashboard, leave it open
2. In another browser/tab, submit a blood request via request.html
3. Verify notification appears in dashboard within 5 seconds
4. Check unread count badge updates
```

### Test Request Approval Flow
```
1. View pending request in dashboard
2. Click "View" to see details in modal
3. Click "Approve" button
4. Verify status changes to "approved"
5. Search for eligible donors in the donor list (no external notification service is configured)
```

### Test Multi-Page Navigation
```
1. Click "Blood Requests" → Verify requests table loads
2. Click "Manage Users" → Verify users table loads
3. Click "Analytics" → Verify chart displays
4. Click "Admin Settings" → Verify admin info displayed
5. Test logout functionality
```

---

## 13. Future Enhancements

### Phase 2 Features
- [ ] Real-time WebSocket notifications (instead of polling)
- [ ] Email/SMS integration for donor notifications
- [ ] Donor compliance tracking
- [ ] Geographic distribution analytics
- [ ] Advanced filtering (date range, blood group combinations)
- [ ] Bulk operations (approve multiple requests)
- [ ] Request status timeline/history

### Phase 3 Features
- [ ] Mobile-responsive admin app
- [ ] Admin user roles (super-admin, regional-admin, reviewer)
- [ ] Advanced audit logs
- [ ] Predictive analytics for demand
- [ ] Integration with lab management systems
- [ ] QR code scanning for donor verification
- [ ] Multi-language support (Hindi, regional languages)

---

## 14. Deployment Checklist

Before production deployment:

- [ ] Change demo credentials to strong password
- [ ] Move admin credentials to environment variables
- [ ] Set up JWT token signing key
- [ ] Configure SSL/HTTPS for admin panel
- [ ] Set up audit logging for all admin actions
- [ ] Test with actual backend database
- [ ] Implement email/SMS notification service
- [ ] Set up admin user management system
- [ ] Create admin onboarding documentation
- [ ] Set up error tracking (Sentry/CloudWatch)
- [ ] Performance test with 1000+ requests/users
- [ ] Security penetration testing

---

## 15. Support & Troubleshooting

### Common Issues

**Issue:** Admin login fails
- **Solution:** Verify `ADMIN_USERNAME`, `ADMIN_PASSWORD`, and `JWT_SECRET` in `.env`
- **Check:** localStorage doesn't have adminCredentials

**Issue:** Notifications don't auto-refresh
- **Solution:** Check browser console for errors
- **Check:** API endpoint is accessible at http://localhost:5000

**Issue:** Request approval button doesn't work
- **Solution:** Ensure backend /admin/requests/:id/approve endpoint exists
- **Check:** Admin token is valid in localStorage

**Issue:** Dashboard cannot load live data
- **Solution:** Start the backend server and confirm MySQL is reachable at `/health`

---

## Contact & Documentation

For questions or issues:
- Email: dev@rakthdhan.com
- GitHub Issues: [Repository Link]
- Internal Wiki: [Internal Documentation Link]

**Last Updated:** April 2, 2026
**Version:** 1.0.0
**Status:** ✓ Ready for Testing