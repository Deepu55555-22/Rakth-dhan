# Admin User Password Management API

## New Endpoints Added

### 1. Change User Password (Admin Only)
**Endpoint:** `PUT /admin/users/:email/change-password`

**Description:** Allows admins to change any user's password directly

**Request:**
```json
{
    "newPassword": "newPassword123"
}
```

**Response (Success):**
```json
{
    "success": true,
    "message": "Password changed successfully for user@email.com"
}
```

**Response (Error):**
```json
{
    "success": false,
    "message": "User not found" / "Password must be at least 6 characters" / "Database error"
}
```

**Example using curl:**
```bash
curl -X PUT http://localhost:5000/admin/users/john@example.com/change-password \
  -H "Content-Type: application/json" \
  -d '{"newPassword":"SecureNewPassword123"}'
```

---

### 2. Get All Users (with full details)
**Endpoint:** `GET /admin/users/full`

**Description:** Returns list of all registered users with complete details

**Response:**
```json
{
    "success": true,
    "users": [
        {
            "id": 1,
            "firstName": "John",
            "lastName": "Doe",
            "email": "john@example.com",
            "phone": "9876543210",
            "blood": "O+",
            "state": "Maharashtra",
            "city": "Mumbai",
            "dateOfBirth": "1990-05-15",
            "age": 33,
            "createdAt": "2025-01-10T10:30:00.000Z"
        }
    ]
}
```

---

## Frontend Integration Example

### HTML Form for Password Change
```html
<div class="modal" id="changePasswordModal">
    <div class="modal-content">
        <span class="close">&times;</span>
        <h2>Change User Password</h2>
        <form id="changePasswordForm">
            <div class="form-group">
                <label for="userEmail">User Email:</label>
                <input type="email" id="userEmail" required readonly>
            </div>
            <div class="form-group">
                <label for="newPassword">New Password:</label>
                <input type="password" id="newPassword" placeholder="Enter new password (min 6 chars)" required>
            </div>
            <div class="form-group">
                <label for="confirmPassword">Confirm Password:</label>
                <input type="password" id="confirmPassword" placeholder="Confirm password" required>
            </div>
            <button type="submit" class="btn-primary">Change Password</button>
        </form>
        <div id="changePasswordMessage"></div>
    </div>
</div>
```

### JavaScript Implementation
```javascript
// Open change password modal
function openChangePasswordModal(email) {
    document.getElementById('userEmail').value = email;
    document.getElementById('changePasswordForm').reset();
    document.getElementById('changePasswordModal').style.display = 'block';
}

// Handle password change
document.getElementById('changePasswordForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    
    const email = document.getElementById('userEmail').value;
    const newPassword = document.getElementById('newPassword').value;
    const confirmPassword = document.getElementById('confirmPassword').value;
    const messageDiv = document.getElementById('changePasswordMessage');
    
    // Validate passwords match
    if (newPassword !== confirmPassword) {
        messageDiv.innerHTML = '<div class="alert alert-error">Passwords do not match!</div>';
        return;
    }
    
    // Validate password length
    if (newPassword.length < 6) {
        messageDiv.innerHTML = '<div class="alert alert-error">Password must be at least 6 characters!</div>';
        return;
    }
    
    try {
        const response = await fetch(`http://localhost:5000/admin/users/${email}/change-password`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ newPassword })
        });
        
        const data = await response.json();
        
        if (data.success) {
            messageDiv.innerHTML = '<div class="alert alert-success">✅ Password changed successfully!</div>';
            setTimeout(() => {
                document.getElementById('changePasswordModal').style.display = 'none';
            }, 1500);
        } else {
            messageDiv.innerHTML = `<div class="alert alert-error">❌ ${data.message}</div>`;
        }
    } catch (error) {
        messageDiv.innerHTML = '<div class="alert alert-error">❌ Error changing password!</div>';
        console.error('Error:', error);
    }
});

// Close modal
document.querySelector('.close').addEventListener('click', () => {
    document.getElementById('changePasswordModal').style.display = 'none';
});
```

---

## Security Notes

✅ **Password Protection:**
- Passwords are hashed using bcryptjs before storing
- Minimum 6 character requirement enforced

⚠️ **Recommended Enhancements:**
1. Add authentication check to ensure only admins can use this endpoint
2. Log admin password changes for audit trail
3. Add rate limiting to prevent brute force attempts
4. Send email notification to user when password is changed
5. Add confirmation step before changing password

---

## Testing

Test endpoint with sample data:
```bash
# Change password for a user
curl -X PUT http://localhost:5000/admin/users/neelampradeep55@gmail.com/change-password \
  -H "Content-Type: application/json" \
  -d '{"newPassword":"AdminChangedPassword123"}'

# Get all users list
curl http://localhost:5000/admin/users/full
```
