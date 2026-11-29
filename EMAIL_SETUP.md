# Gmail Setup for Password Reset Emails

## Option 1: Use Gmail with App Password (Recommended)

### Step 1: Enable 2-Factor Authentication
1. Go to [myaccount.google.com](https://myaccount.google.com)
2. Click **Security** on the left sidebar
3. Scroll to "How you sign in to Google" 
4. Enable **2-Step Verification**

### Step 2: Generate App Password
1. Go back to Security settings
2. Find **App passwords** (appears after 2FA is enabled)
3. Select **Mail** and **Windows Computer**
4. Google will generate a 16-character password
5. Copy this password

### Step 3: Update server.js
Replace the placeholder in line 72:
```javascript
pass: 'your-app-password' 
```
with:
```javascript
pass: 'xxxx xxxx xxxx xxxx' // Your 16-character app password from Google
```

---

## Option 2: Use Mailtrap for Testing (Easiest for Development)

### Step 1: Create Mailtrap Account
1. Go to [mailtrap.io](https://mailtrap.io)
2. Sign up for free
3. Create a new project

### Step 2: Get Credentials
1. In Mailtrap, go to your inbox
2. Click **Integrations** → **Nodemailer**
3. Copy the configuration

### Step 3: Update server.js
Replace the emailTransporter function with:
```javascript
function getEmailTransporter() {
    if (!emailTransporter) {
        emailTransporter = nodemailer.createTransport({
            host: "smtp.mailtrap.io",
            port: 465,
            auth: {
                user: "your_mailtrap_user",
                pass: "your_mailtrap_password"
            }
        });
    }
    return emailTransporter;
}
```

---

## Testing Email Functionality

After setup, test with:
```bash
curl -X POST http://localhost:5000/forgot-password \
  -H "Content-Type: application/json" \
  -d '{"email":"your-email@gmail.com"}'
```

If successful, you'll see the reset email in Mailtrap inbox or Gmail spam folder.
