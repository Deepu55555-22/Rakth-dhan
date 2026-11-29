// Admin Panel JavaScript - Blood Donation Platform
// Handles authentication, request notifications, user management, and analytics

const API_URL = (location.hostname === 'localhost' || location.hostname === '127.0.0.1')
    ? 'http://localhost:5000'
    : window.location.origin;
let currentPage = 'dashboard';
let allRequests = [];
let allUsers = [];
let refreshNotificationsInProgress = false;

function getAdminToken() {
    try {
        return JSON.parse(localStorage.getItem('adminCredentials') || '{}').token || '';
    } catch (error) {
        localStorage.removeItem('adminCredentials');
        return '';
    }
}

function withAdminAuth(options = {}) {
    return {
        ...options,
        headers: {
            ...(options.headers || {}),
            Authorization: `Bearer ${getAdminToken()}`
        }
    };
}

function expireAdminSession() {
    localStorage.removeItem('adminCredentials');
    window.location.href = 'admin-login.html';
}

function escapeAdminHtml(value) {
    return String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function safeRequestId(value) {
    const id = String(value ?? '');
    return /^\d+$/.test(id) || /^[a-f\d]{24}$/i.test(id) ? id : '';
}

async function fetchRequestData(urls, options = {}) {
    let lastError;

    for (const url of urls) {
        try {
            const response = await fetch(url, withAdminAuth(options));
            if (response.status === 401 || response.status === 403) {
                expireAdminSession();
                throw new Error('Admin session expired or unauthorized.');
            }
            if (!response.ok) {
                if (response.status === 404) {
                    continue;
                }
                lastError = new Error(`Failed to fetch ${url}: HTTP ${response.status}`);
                continue;
            }

            const data = await response.json();
            if (Array.isArray(data)) {
                return data;
            }
            if (Array.isArray(data.requests)) {
                return data.requests;
            }
            if (Array.isArray(data.data)) {
                return data.data;
            }
            if (Array.isArray(data.items)) {
                return data.items;
            }
            return data;
        } catch (error) {
            lastError = error;
        }
    }

    throw lastError || new Error('Unable to fetch request data from any endpoint');
}

function getLocalStoredRequests() {
    try {
        const raw = localStorage.getItem('bloodRequests') || localStorage.getItem('requests') || '[]';
        const data = JSON.parse(raw || '[]');
        return Array.isArray(data) ? data : [];
    } catch (error) {
        console.error('Error reading localStorage requests:', error);
        return [];
    }
}

function computeRequestStats(requests) {
    const stats = {
        total: requests.length,
        pending: 0,
        approved: 0,
        active: 0
    };

    requests.forEach(req => {
        const status = (req.status || '').toLowerCase();
        if (status === 'pending') {
            stats.pending += 1;
            stats.active += 1;
        } else if (status === 'approved') {
            stats.approved += 1;
            stats.active += 1;
        } else if (status === 'completed') {
            // completed requests are not active
        } else if (status === 'rejected' || status === 'cancelled') {
            // do not count rejected/cancelled
        } else {
            stats.active += 1;
        }
    });

    return stats;
}

function loadRequestsFromLocalStorage() {
    const requests = getLocalStoredRequests();
    allRequests = Array.isArray(requests) ? requests : [];
    return allRequests;
}

// Initialize admin panel on page load
document.addEventListener('DOMContentLoaded', () => {
    if (!verifyAdminAccess()) return;
    initializeNavigation();

    const urlPage = new URLSearchParams(window.location.search).get('page');
    const isAdminSpa = Boolean(document.querySelector('.page'));
    if (urlPage && isAdminSpa) {
        navigateToPage(urlPage);
    } else if (document.getElementById('notifications-list')) {
        loadDashboard();
    } else if (document.getElementById('bloodGroupChart')) {
        currentPage = 'analytics';
        loadAnalytics();
    }

    initRequestFilters();
    if (document.getElementById('notifications-list')) {
        setInterval(refreshNotifications, 2000);
    }
});

/**
 * Verify that an admin session token is present and not expired.
 */
function verifyAdminAccess() {
    const adminCredentials = localStorage.getItem('adminCredentials');

    if (!adminCredentials) {
        window.location.href = 'admin-login.html';
        return false;
    }

    try {
        const admin = JSON.parse(adminCredentials);

        if (admin.role !== 'admin' || !admin.token || !admin.expiresAt ||
            new Date(admin.expiresAt).getTime() <= Date.now()) {
            expireAdminSession();
            return false;
        }

        const usernameEl = document.getElementById('admin-username');
        const emailEl = document.getElementById('admin-email');
        const lastLoginEl = document.getElementById('admin-last-login');

        if (usernameEl) usernameEl.textContent = admin.username || 'Admin';
        if (emailEl) emailEl.textContent = admin.email || 'admin@rakthdhan.com';
        if (lastLoginEl) lastLoginEl.textContent = formatDate(admin.lastLogin) || 'Today';

        return true;
    } catch (e) {
        console.error('Invalid admin credentials:', e);
        localStorage.removeItem('adminCredentials');
        window.location.href = 'admin-login.html';
        return false;
    }
}

/**
 * Initialize sidebar navigation
 */
function initializeNavigation() {
    const menuLinks = document.querySelectorAll('.menu-link');
    
    menuLinks.forEach(link => {
        link.addEventListener('click', (e) => {
            e.preventDefault();
            const page = link.dataset.page;
            navigateToPage(page);
        });
    });

    // Logout handlers
    const logoutLinks = document.querySelectorAll('#logout-link, #logout-btn');
    logoutLinks.forEach(link => {
        link.addEventListener('click', (e) => {
            e.preventDefault();
            logout();
        });
    });

    // Modal close button
    const modalClose = document.querySelector('.modal-close');
    if (modalClose) {
        modalClose.addEventListener('click', () => {
            document.getElementById('requestModal').classList.remove('active');
        });
    }

    // Close modal on outside click
    window.addEventListener('click', (e) => {
        const modal = document.getElementById('requestModal');
        if (e.target === modal) {
            modal.classList.remove('active');
        }
    });
}

/**
 * Navigate between different admin pages
 */
function navigateToPage(page) {
    if (!verifyAdminAccess()) {
        return;
    }

    currentPage = page;

    // Hide all pages
    const pages = document.querySelectorAll('.page');
    pages.forEach(p => p.style.display = 'none');

    const target = document.getElementById(`${page}-page`);
    if (!target) {
        console.warn(`Page '${page}' not found, defaulting to dashboard`);
        document.getElementById('dashboard-page').style.display = 'block';
        return;
    }

    // Show selected page
    target.style.display = 'block';

    // Update active menu link
    document.querySelectorAll('.menu-link').forEach(link => {
        link.classList.remove('active');
    });
    const activeLink = document.querySelector(`[data-page="${page}"]`);
    if (activeLink) {
        activeLink.classList.add('active');
    }

    // Load page-specific data
    if (page === 'dashboard') {
        loadDashboard();
    } else if (page === 'requests') {
        loadAllRequests();
        initRequestFilters();
    } else if (page === 'users') {
        loadAllUsers();
    } else if (page === 'analytics') {
        loadAnalytics();
    }
}

/**
 * Load dashboard with statistics and recent notifications
 */
async function loadDashboard() {
    let statsLoaded = false;

    try {
        const statsResponse = await fetch(`${API_URL}/admin/stats`, withAdminAuth());
        if (statsResponse.status === 401 || statsResponse.status === 403) {
            expireAdminSession();
            return;
        }
        if (statsResponse.ok) {
            const stats = await statsResponse.json();
            updateStatistics(stats);
            statsLoaded = true;
        } else {
            throw new Error(`Stats request failed with status ${statsResponse.status}`);
        }
    } catch (error) {
        console.warn('Unable to load /admin/stats, using local storage fallback:', error);
    }

    await loadRecentRequests();

    if (!statsLoaded) {
        try {
            // Load statistics from backend API for accurate data
            const response = await fetch(`${API_URL}/requests`, withAdminAuth());
            const requests = await response.json();
            const requestList = Array.isArray(requests) ? requests : [];
            
            if (requestList.length > 0) {
                const stats = computeRequestStats(requestList);
                
                // Count unique donors
                const donorsResponse = await fetch(`${API_URL}/users`, withAdminAuth());
                const donorsList = await donorsResponse.json();
                const donorCount = Array.isArray(donorsList) ? donorsList.length : 0;
                
                updateStatistics({
                    totalDonors: donorCount,
                    activeRequests: stats.active,
                    pendingApprovals: stats.pending,
                    approvedRequests: stats.approved
                });
            } else {
                // No requests from API, use empty stats
                updateStatistics({
                    totalDonors: 0,
                    activeRequests: 0,
                    pendingApprovals: 0,
                    approvedRequests: 0
                });
            }
        } catch (error) {
            console.error('Error loading statistics from API:', error);
            // Fall back to local storage if API fails
            const localRequests = loadRequestsFromLocalStorage();
            if (localRequests.length > 0) {
                const stats = computeRequestStats(localRequests);
                updateStatistics({
                    totalDonors: 0,
                    activeRequests: stats.active,
                    pendingApprovals: stats.pending,
                    approvedRequests: stats.approved
                });
            } else {
                loadDashboardOffline();
            }
        }
    }
}

/**
 * Update dashboard statistics
 */
function updateStatistics(stats) {
    const setValue = (id, value) => {
        const el = document.getElementById(id);
        if (el) el.textContent = value;
    };

    setValue('total-donors', stats.totalDonors ?? 0);
    setValue('active-requests', stats.activeRequests ?? 0);
    setValue('pending-approvals', stats.pendingApprovals ?? 0);
    setValue('approved-requests', stats.approvedRequests ?? 0);

    const lastUpdatedEl = document.getElementById('last-updated');
    if (lastUpdatedEl) {
        lastUpdatedEl.textContent = `Updated: ${formatTime(new Date())}`;
    }
}

/**
 * Load recent blood requests and display as notifications
 * This is the REAL-TIME NOTIFICATION SYSTEM
 */
async function loadRecentRequests() {
    try {
        const urls = [
            `${API_URL}/admin/requests?status=pending&limit=10`,
            `${API_URL}/requests?status=pending&limit=10`,
            `${API_URL}/blood-requests?status=pending&limit=10`,
            `${API_URL}/blood-requests?limit=10`
        ];

        const requests = await fetchRequestData(urls);
        allRequests = Array.isArray(requests) ? requests : [];

        const notificationsList = document.getElementById('notifications-list');
        const unreadCount = document.getElementById('unread-count');

        if (requests.length === 0) {
            notificationsList.innerHTML = `
                <div class="no-notifications">
                    <i class="fas fa-inbox"></i>
                    <p>No pending blood requests at the moment</p>
                </div>
            `;
            unreadCount.textContent = '0';
            return;
        }

        // Build notification items
        let html = '';
        requests.forEach(request => {
            const isNew = isRequestNew(request.createdAt);
            const bgColor = getBgColorForBloodGroup(request.bloodGroup);
            const requestId = safeRequestId(request.id);
            const phone = String(request.phone || '').replace(/[^\d+]/g, '');
            const userPhone = String(request.userPhone || '').replace(/[^\d+]/g, '');

            html += `
                <div class="notification-item ${isNew ? 'new' : ''}">
                    <div class="notification-content">
                        <h4>
                            <span style="background: ${bgColor}; color: white; padding: 0.3rem 0.6rem; border-radius: 4px; font-size: 0.85rem;">
                                ${escapeAdminHtml(request.bloodGroup)}
                            </span>
                            Blood Needed - ${escapeAdminHtml(request.unitsNeeded)} units
                        </h4>
                        <p><strong>Patient:</strong> ${escapeAdminHtml(request.requesterName)}</p>
                        <p><strong>📱 Contact Phone:</strong> <a href="tel:${escapeAdminHtml(phone)}" style="color: #4338ca; text-decoration: none; font-weight: 600;">${escapeAdminHtml(request.phone)}</a></p>
                        <p><strong>📱 Registered Phone:</strong> <a href="tel:${escapeAdminHtml(userPhone)}" style="color: #16a34a; text-decoration: none; font-weight: 600;">${escapeAdminHtml(request.userPhone)}</a></p>
                        <p><strong>📧 Email:</strong> ${escapeAdminHtml(request.email)}</p>
                        <p><strong>Hospital/Location:</strong> ${escapeAdminHtml(request.location)}</p>
                        <p><strong>Urgency:</strong> <span style="color: ${request.urgency === 'critical' ? '#dc3545' : '#ffc107'}; font-weight: 600;">${escapeAdminHtml(request.urgency?.toUpperCase())}</span></p>
                        <p class="notification-time">${formatTime(new Date(request.createdAt))}</p>
                    </div>
                    <div class="notification-actions">
                        <button class="btn-view" onclick="viewRequestDetails('${requestId}')">View</button>
                        <button class="btn-approve" onclick="approveRequest('${requestId}')">Approve</button>
                        <button class="btn-reject" onclick="rejectRequest('${requestId}')">Reject</button>
                    </div>
                </div>
            `;
        });

        notificationsList.innerHTML = html;
        unreadCount.textContent = requests.filter(r => isRequestNew(r.createdAt)).length;
        
    } catch (error) {
        if (!getAdminToken()) return;
        console.error('Error loading recent requests from backend:', error);
        const fallbackRequests = loadRequestsFromLocalStorage();
        if (fallbackRequests.length > 0) {
            const notificationsList = document.getElementById('notifications-list');
            const unreadCount = document.getElementById('unread-count');
            let html = '';

            fallbackRequests.forEach(request => {
                const isNew = isRequestNew(request.createdAt);
                const bgColor = getBgColorForBloodGroup(request.bloodGroup);
                const requestId = safeRequestId(request.id);
                const phone = String(request.phone || '').replace(/[^\d+]/g, '');
                const userPhone = String(request.userPhone || '').replace(/[^\d+]/g, '');
                html += `
                    <div class="notification-item ${isNew ? 'new' : ''}">
                        <div class="notification-content">
                            <h4>
                                <span style="background: ${bgColor}; color: white; padding: 0.3rem 0.6rem; border-radius: 4px; font-size: 0.85rem;">
                                    ${escapeAdminHtml(request.bloodGroup)}
                                </span>
                                Blood Needed - ${escapeAdminHtml(request.unitsNeeded)} units
                            </h4>
                            <p><strong>Patient:</strong> ${escapeAdminHtml(request.requesterName)}</p>
                            <p><strong>📱 Contact Phone:</strong> <a href="tel:${escapeAdminHtml(phone)}" style="color: #4338ca; text-decoration: none; font-weight: 600;">${escapeAdminHtml(request.phone)}</a></p>
                            <p><strong>📱 Registered Phone:</strong> <a href="tel:${escapeAdminHtml(userPhone)}" style="color: #16a34a; text-decoration: none; font-weight: 600;">${escapeAdminHtml(request.userPhone)}</a></p>
                            <p><strong>📧 Email:</strong> ${escapeAdminHtml(request.email)}</p>
                            <p><strong>Hospital/Location:</strong> ${escapeAdminHtml(request.location)}</p>
                            <p><strong>Urgency:</strong> <span style="color: ${request.urgency === 'critical' ? '#dc3545' : '#ffc107'}; font-weight: 600;">${escapeAdminHtml(request.urgency?.toUpperCase())}</span></p>
                            <p class="notification-time">${formatTime(new Date(request.createdAt))}</p>
                        </div>
                        <div class="notification-actions">
                            <button class="btn-view" onclick="viewRequestDetails('${requestId}')">View</button>
                            <button class="btn-approve" onclick="approveRequest('${requestId}')">Approve</button>
                            <button class="btn-reject" onclick="rejectRequest('${requestId}')">Reject</button>
                        </div>
                    </div>
                `;
            });

            notificationsList.innerHTML = html;
            unreadCount.textContent = fallbackRequests.filter(r => isRequestNew(r.createdAt)).length;
        } else {
            document.getElementById('unread-count').textContent = '0';
        }
    }
}

/**
 * Check if request was created less than 1 hour ago
 */
function isRequestNew(createdAt) {
    const requestTime = new Date(createdAt).getTime();
    const currentTime = new Date().getTime();
    const oneHourMs = 60 * 60 * 1000;
    return (currentTime - requestTime) < oneHourMs;
}

/**
 * Get color for blood group for visual distinction
 */
function getBgColorForBloodGroup(bloodGroup) {
    const colors = {
        'O+': '#dc3545',
        'O-': '#721c24',
        'A+': '#fd7e14',
        'A-': '#856404',
        'B+': '#0056b3',
        'B-': '#004085',
        'AB+': '#6f42c1',
        'AB-': '#3e2c75'
    };
    return colors[bloodGroup] || '#667eea';
}

/**
 * View full request details in modal
 */
function viewRequestDetails(requestId) {
    const request = allRequests.find(r => String(r.id) === String(requestId));
    if (!request) return;

    const modalBody = document.getElementById('modal-body');
    const bgColor = getBgColorForBloodGroup(request.bloodGroup);

    modalBody.innerHTML = `
        <div style="margin-bottom: 1.5rem;">
            <h3><strong>Blood Group:</strong> <span style="background: ${bgColor}; color: white; padding: 0.5rem 1rem; border-radius: 4px; font-weight: 600; font-size: 1rem;">${escapeAdminHtml(request.bloodGroup)}</span></h3>
        </div>
        
        <div style="margin-bottom: 1rem;">
            <p><strong>Requester Name:</strong> ${escapeAdminHtml(request.requesterName)}</p>
            <p><strong>Patient Name:</strong> ${escapeAdminHtml(request.patientName || 'Not specified')}</p>
            <p><strong>📱 Contact Phone:</strong> <a href="tel:${escapeAdminHtml(String(request.phone || '').replace(/[^\d+]/g, ''))}" style="color: #4338ca; text-decoration: none; font-weight: 600; font-size: 1.1em;">${escapeAdminHtml(request.phone)}</a></p>
            <p><strong>📱 Registered Phone:</strong> <a href="tel:${escapeAdminHtml(String(request.userPhone || '').replace(/[^\d+]/g, ''))}" style="color: #16a34a; text-decoration: none; font-weight: 600; font-size: 1.1em;">${escapeAdminHtml(request.userPhone)}</a></p>
            <p><strong>📧 Email:</strong> ${escapeAdminHtml(request.email)}</p>
        </div>

        <div style="margin-bottom: 1rem;">
            <p><strong>Hospital/Location:</strong> ${escapeAdminHtml(request.location)}</p>
            <p><strong>Units Needed:</strong> ${escapeAdminHtml(request.unitsNeeded)} units</p>
            <p><strong>Urgency Level:</strong> <span style="color: ${request.urgency === 'critical' ? '#dc3545' : '#ffc107'}; font-weight: 600;">${escapeAdminHtml(request.urgency?.toUpperCase())}</span></p>
            <p><strong>Medical Condition:</strong> ${escapeAdminHtml(request.medicalCondition)}</p>
        </div>

        <div style="margin-bottom: 1rem;">
            <p><strong>Request Date:</strong> ${formatDate(new Date(request.createdAt))}</p>
            <p><strong>Status:</strong> <span class="status-badge status-${escapeAdminHtml(request.status)}">${escapeAdminHtml(request.status?.toUpperCase())}</span></p>
        </div>

        <div style="margin-top: 2rem; display: flex; gap: 1rem;">
            <button class="btn-approve" onclick="approveRequest('${safeRequestId(request.id)}')" style="flex: 1; padding: 0.8rem;">Approve Request</button>
            <button class="btn-reject" onclick="rejectRequest('${safeRequestId(request.id)}')" style="flex: 1; padding: 0.8rem;">Reject Request</button>
        </div>
    `;

    document.getElementById('requestModal').classList.add('active');
}

/**
 * Approve a blood request - matches eligible donors
 */
async function approveRequest(requestId) {
    try {
        console.log(`Approving request ${requestId}...`);
        
        const adminCredentials = localStorage.getItem('adminCredentials');
        if (!adminCredentials) {
            alert('Error: Admin credentials not found. Please login again.');
            return;
        }

        const adminData = JSON.parse(adminCredentials);
        
        const response = await fetch(`${API_URL}/admin/requests/${requestId}/approve`, {
            method: 'PUT',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${getAdminToken()}`
            },
            body: JSON.stringify({
                approvedBy: adminData.email,
                approvedAt: new Date().toISOString()
            })
        });

        const responseData = await response.json();
        
        if (response.ok && responseData.success) {
            alert('Request approved successfully.');
            // Safely close modal if it exists
            const modal = document.getElementById('requestModal');
            if (modal) {
                modal.classList.remove('active');
            }
            loadDashboard();
        } else {
            const errorMessage = responseData.message || 'Failed to approve request';
            console.error('Approval failed:', errorMessage);
            alert(`Error approving request: ${errorMessage}\n\nPlease ensure:\n1. Backend server is running\n2. Request ID is valid\n3. Try refreshing the page`);
        }
    } catch (error) {
        console.error('Error approving request:', error);
        alert('Error approving request: ' + error.message + '\n\nPlease check:\n1. Is the backend server running (node server.js)?\n2. Is MySQL running?\n3. Check the browser console for more details');
    }
}

/**
 * Reject a blood request
 */
async function rejectRequest(requestId) {
    const reason = prompt('Enter reason for rejection:');
    if (!reason) return;

    try {
        const adminCredentials = localStorage.getItem('adminCredentials');
        if (!adminCredentials) {
            alert('Error: Admin credentials not found. Please login again.');
            return;
        }

        const adminData = JSON.parse(adminCredentials);

        const response = await fetch(`${API_URL}/admin/requests/${requestId}/reject`, {
            method: 'PUT',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${getAdminToken()}`
            },
            body: JSON.stringify({
                rejectionReason: reason,
                rejectedBy: adminData.email,
                rejectedAt: new Date().toISOString()
            })
        });

        const responseData = await response.json();

        if (response.ok && responseData.success) {
            alert('Request rejected successfully.');
            // Safely close modal if it exists
            const modal = document.getElementById('requestModal');
            if (modal) {
                modal.classList.remove('active');
            }
            loadDashboard();
        } else {
            const errorMessage = responseData.message || 'Failed to reject request';
            console.error('Rejection failed:', errorMessage);
            alert(`Error rejecting request: ${errorMessage}\n\nPlease ensure:\n1. Backend server is running\n2. Request ID is valid`);
        }
    } catch (error) {
        console.error('Error rejecting request:', error);
        alert('Error rejecting request: ' + error.message + '\n\nPlease check the browser console');
    }
}

/**
 * Load all requests for the requests management page
 */
async function loadAllRequests() {
    try {
        const urls = [
            `${API_URL}/admin/requests?limit=50`,
            `${API_URL}/requests?limit=50`,
            `${API_URL}/blood-requests?limit=50`
        ];

        const requests = await fetchRequestData(urls);
        allRequests = Array.isArray(requests) ? requests : [];

        const tbody = document.getElementById('requests-tbody');
        
        if (requests.length === 0) {
            tbody.innerHTML = '<tr><td colspan="7" style="text-align:center; padding: 2rem;">No requests found</td></tr>';
            return;
        }

        renderRequestsTable(requests);
    } catch (error) {
        if (!getAdminToken()) return;
        console.error('Error loading requests from backend:', error);
        const fallbackRequests = loadRequestsFromLocalStorage();
        const tbody = document.getElementById('requests-tbody');

        if (fallbackRequests.length === 0) {
            tbody.innerHTML = '<tr><td colspan="7" style="text-align:center; padding: 2rem; color: #999;">Error loading requests. Please try again.</td></tr>';
            return;
        }

        renderRequestsTable(fallbackRequests);
    }
}

/**
 * Render requests in table
 */
function renderRequestsTable(requests) {
    const tbody = document.getElementById('requests-tbody');

    if (!requests || requests.length === 0) {
        tbody.innerHTML = '<tr><td colspan="7" style="text-align:center; padding: 2rem; color: #999;">No requests found</td></tr>';
        return;
    }

    let html = '';
    requests.forEach(request => {
        const requestId = safeRequestId(request.id);
        const status = escapeAdminHtml(request.status?.toUpperCase());
        html += `
            <tr>
                <td>${escapeAdminHtml(request.requesterName)}</td>
                <td><strong style="color: ${getBgColorForBloodGroup(request.bloodGroup)};">${escapeAdminHtml(request.bloodGroup)}</strong></td>
                <td>${escapeAdminHtml(request.unitsNeeded)} units</td>
                <td>${escapeAdminHtml(request.location || `${request.city || ''}${request.city && request.state ? ', ' : ''}${request.state || ''}`)}</td>
                <td><span class="status-badge status-${escapeAdminHtml(request.status)}">${status}</span></td>
                <td>${formatDate(new Date(request.createdAt))}</td>
                <td>
                    <button class="btn-view" onclick="viewRequestDetails('${requestId}')">Details</button>
                </td>
            </tr>
        `;
    });

    tbody.innerHTML = html;
}

/**
 * Initialize filters for requests page
 */
function initRequestFilters() {
    const bloodSelect = document.getElementById('request-filter-blood');
    const stateSelect = document.getElementById('request-filter-state');
    const citySelect = document.getElementById('request-filter-city');

    if (!bloodSelect || !stateSelect || !citySelect) return;

    initStateCityDropdowns('request-filter-state', 'request-filter-city');
    bloodSelect.value = '';
    stateSelect.value = '';
    citySelect.innerHTML = '<option value="">City (any)</option>';
    citySelect.disabled = true;
}

/**
 * Apply filters for requests list
 */
function applyRequestFilters() {
    const bloodGroup = document.getElementById('request-filter-blood').value;
    const state = document.getElementById('request-filter-state').value;
    const city = document.getElementById('request-filter-city').value;

    const filtered = allRequests.filter(req => {
        const byBlood = bloodGroup ? req.bloodGroup === bloodGroup : true;
        const byState = state ? ((req.state || req.location || '').toLowerCase().includes(state.toLowerCase())) : true;
        const byCity = city ? ((req.city || req.location || '').toLowerCase().includes(city.toLowerCase())) : true;
        return byBlood && byState && byCity;
    });

    renderRequestsTable(filtered);
}

/**
 * Clear request filters
 */
function clearRequestFilters() {
    document.getElementById('request-filter-blood').value = '';
    document.getElementById('request-filter-state').value = '';
    document.getElementById('request-filter-city').innerHTML = '<option value="">City (any)</option>';
    document.getElementById('request-filter-city').disabled = true;
    renderRequestsTable(allRequests);
}

/**
 * Load all users for user management page
 */
async function loadAllUsers() {
    try {
        const response = await fetch(`${API_URL}/users`, withAdminAuth());
        
        if (!response.ok) {
            throw new Error('Failed to load users');
        }

        const body = await response.json();
        const users = Array.isArray(body)
            ? body
            : (Array.isArray(body.users) ? body.users : []);

        if (!Array.isArray(users)) {
            throw new Error('Invalid users payload');
        }

        allUsers = users;

        const tbody = document.getElementById('users-tbody');
        
        if (users.length === 0) {
            tbody.innerHTML = '<tr><td colspan="6" style="text-align:center; padding: 2rem;">No users found</td></tr>';
            return;
        }

        let html = '';
        users.forEach(user => {
            const fullName = `${user.firstName || ''} ${user.lastName || ''}`.trim();
            const bloodGroup = user.blood || user.bloodGroup || '-';
            const color = getBgColorForBloodGroup(bloodGroup);

            html += `
                <tr>
                    <td>${escapeAdminHtml(fullName || '-')}</td>
                    <td>${escapeAdminHtml(user.email || '-')}</td>
                    <td>${escapeAdminHtml(user.phone || '-')}</td>
                    <td><strong style="color: ${color};">${escapeAdminHtml(bloodGroup)}</strong></td>
                    <td>${escapeAdminHtml(user.state || '-')}</td>
                    <td>${escapeAdminHtml(user.city || '-')}</td>
                </tr>
            `;
        });

        tbody.innerHTML = html;
    } catch (error) {
        console.error('Error loading users:', error);
        document.getElementById('users-tbody').innerHTML = 
            '<tr><td colspan="6" style="text-align:center; padding: 2rem; color: #999;">Error loading users</td></tr>';
    }
}

/**
 * Load and display analytics
 */
async function loadAnalytics() {
    try {
        const response = await fetch(`${API_URL}/admin/analytics`, withAdminAuth());
        
        if (!response.ok) {
            throw new Error('Failed to load analytics');
        }

        const analytics = await response.json();
        const distribution = analytics.bloodGroupDistribution ||
            Object.fromEntries((analytics.bloodGroups || []).map(group => [group.blood, Number(group.count)]));
        displayBloodGroupChart(distribution);
    } catch (error) {
        console.error('Error loading analytics:', error);
    }
}

/**
 * Display blood group distribution chart
 */
function displayBloodGroupChart(data) {
    const ctx = document.getElementById('bloodGroupChart').getContext('2d');
    
    new Chart(ctx, {
        type: 'bar',
        data: {
            labels: ['O+', 'O-', 'A+', 'A-', 'B+', 'B-', 'AB+', 'AB-'],
            datasets: [{
                label: 'Donors by Blood Group',
                data: [
                    data['O+'] || 0,
                    data['O-'] || 0,
                    data['A+'] || 0,
                    data['A-'] || 0,
                    data['B+'] || 0,
                    data['B-'] || 0,
                    data['AB+'] || 0,
                    data['AB-'] || 0
                ],
                backgroundColor: [
                    '#dc3545', '#721c24', '#fd7e14', '#856404',
                    '#0056b3', '#004085', '#6f42c1', '#3e2c75'
                ]
            }]
        },
        options: {
            responsive: true,
            plugins: {
                legend: {
                    display: true
                }
            },
            scales: {
                y: {
                    beginAtZero: true
                }
            }
        }
    });
}

/**
 * Refresh notifications every 2 seconds (for real-time updates)
 */
async function refreshNotifications() {
    if (currentPage !== 'dashboard' || refreshNotificationsInProgress) {
        return;
    }

    refreshNotificationsInProgress = true;
    try {
        await loadRecentRequests();
    } catch (error) {
        console.error('Error refreshing notifications:', error);
    } finally {
        refreshNotificationsInProgress = false;
    }
}

/**
 * Load dashboard from localStorage if API is unavailable
 */
function loadDashboardOffline() {
    console.log('Loading dashboard offline - backend unavailable');

    updateStatistics({
        totalDonors: 0,
        activeRequests: 0,
        pendingApprovals: 0,
        approvedRequests: 0
    });

    const notificationsList = document.getElementById('notifications-list');
    if (notificationsList) {
        notificationsList.innerHTML = `
            <div class="no-notifications">
                Cannot load live requests. Start the backend server and refresh the page.
            </div>
        `;
    }

    const unreadCount = document.getElementById('unread-count');
    if (unreadCount) {
        unreadCount.textContent = '0';
    }
}

/**
 * View user details
 */
function viewUserDetails(userId) {
    const user = allUsers.find(u => u.id === userId);
    if (!user) return;

    alert(`User: ${user.name}\nEmail: ${user.email}\nBlood Group: ${user.bloodGroup}\nPhone: ${user.phone}`);
}

/**
 * Logout admin user
 */
function logout() {
    if (confirm('Are you sure you want to logout?')) {
        localStorage.removeItem('adminCredentials');
        window.location.href = 'admin-login.html';
    }
}

/**
 * Utility: Format time
 */
function formatTime(date) {
    const now = new Date();
    const diffMs = now - date;
    const diffMins = Math.floor(diffMs / 60000);
    const diffHours = Math.floor(diffMs / 3600000);
    const diffDays = Math.floor(diffMs / 86400000);

    if (diffMins < 1) return 'Just now';
    if (diffMins < 60) return `${diffMins}m ago`;
    if (diffHours < 24) return `${diffHours}h ago`;
    if (diffDays < 7) return `${diffDays}d ago`;
    
    return date.toLocaleDateString();
}

/**
 * Utility: Format date
 */
function formatDate(date) {
    return date.toLocaleDateString('en-IN', { 
        year: 'numeric', 
        month: 'short', 
        day: 'numeric'
    });
}
