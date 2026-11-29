/**
 * Blood Request System - Frontend
 * Handles form submission, API calls, and request management
 */

const API_URL = 'http://localhost:5000';

function escapeRequestHtml(value) {
    return String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

// Submit Blood Request
async function submitBloodRequest(event) {
    event.preventDefault();

    // Get user session data
    const sessionData = JSON.parse(localStorage.getItem('userSession') || '{}');
    if (!sessionData.email) {
        showMessage('Please login to submit a blood request', 'error');
        setTimeout(() => {
            window.location.href = 'login.html';
        }, 2000);
        return;
    }

    const formData = {
        email: sessionData.email,
        blood_type: document.getElementById('blood-type').value,
        quantity: parseInt(document.getElementById('units-needed').value),
        state: document.getElementById('request-state').value,
        city: document.getElementById('request-city').value,
        hospital: document.getElementById('hospital-name').value,
        urgency: document.getElementById('urgency').value,
        reason: document.getElementById('reason').value
    };

    try {
        const response = await fetch(`${API_URL}/request`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${sessionData.token || ''}`
            },
            body: JSON.stringify(formData)
        });

        const data = await response.json();

        if (data.success) {
            showMessage('✓ Blood request submitted successfully! Admin will review it soon.', 'success');
            document.getElementById('request-form').reset();
            await loadUserRequests();
        } else {
            showMessage('Failed to submit request: ' + (data.message || 'Unknown error'), 'error');
        }
    } catch (error) {
        console.error('Error submitting request:', error);
        showMessage('Error: Could not connect to server. Make sure backend is running.', 'error');
    }
}

// Load User's Blood Requests
async function loadUserRequests() {
    const sessionData = JSON.parse(localStorage.getItem('userSession') || '{}');
    if (!sessionData.email) {
        return;
    }

    try {
        const response = await fetch(`${API_URL}/requests/${encodeURIComponent(sessionData.email)}`, {
            headers: { Authorization: `Bearer ${sessionData.token || ''}` }
        });
        if (!response.ok) throw new Error(`Request history failed: HTTP ${response.status}`);
        const data = await response.json();

        const container = document.getElementById('user-requests');

        if (!data.success || !Array.isArray(data.requests) || data.requests.length === 0) {
            container.innerHTML = '<p style="color: #999;">No blood requests yet.</p>';
            return;
        }

        const requestsHTML = data.requests.map(request => `
            <div class="request-card">
                <p>
                    <strong>Blood Type:</strong> ${escapeRequestHtml(request.blood_type)} | 
                    <strong>Quantity:</strong> ${escapeRequestHtml(request.quantity)} units |
                    <span class="status-badge ${escapeRequestHtml(request.status)}">${escapeRequestHtml(request.status?.toUpperCase())}</span>
                </p>
                <p><strong>Hospital:</strong> ${escapeRequestHtml(request.hospital)}</p>
                <p><strong>Location:</strong> ${escapeRequestHtml(request.city)}, ${escapeRequestHtml(request.state)}</p>
                <p><strong>Urgency:</strong> ${escapeRequestHtml(request.urgency ? request.urgency.charAt(0).toUpperCase() + request.urgency.slice(1) : '')}</p>
                <p><strong>Reason:</strong> ${escapeRequestHtml(request.reason)}</p>
                <p><strong>Submitted:</strong> ${escapeRequestHtml(new Date(request.created_at).toLocaleDateString())}</p>
            </div>
        `).join('');

        container.innerHTML = requestsHTML;
    } catch (error) {
        console.error('Error loading requests:', error);
        document.getElementById('user-requests').innerHTML = '<p style="color: #e74c3c;">Error loading requests</p>';
    }
}

// Show Message
function showMessage(message, type) {
    const messageDiv = document.getElementById('message');
    if (messageDiv) {
        messageDiv.textContent = message;
        messageDiv.className = `message ${type}`;
        setTimeout(() => {
            messageDiv.className = 'message';
        }, 5000);
    }
}

// Initialize on page load
document.addEventListener('DOMContentLoaded', () => {
    const form = document.getElementById('request-form');
    if (form) {
        form.addEventListener('submit', submitBloodRequest);
    }
    loadUserRequests();
});
