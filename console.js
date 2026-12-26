const CHATCHAT_CLIENT_ID = "9c45f09626924ffc387e39a56c901fd9";
const REDIRECT_URI = window.location.origin + window.location.pathname;
const API_BASE_URL = ""; // เชื่อมต่อกับเซิร์ฟเวอร์ในแอปโดยตรง
const DEFAULT_ADMIN_EMAILS = ['zeegodstudio04@gmail.com'];

function isStaticConsoleHost() {
    if (document.querySelector('meta[name="shenall-backend"][content="active"]')) return false;
    const host = (window.location.hostname || '').toLowerCase();
    return !API_BASE_URL && (host.endsWith('.github.io') || host === 'shenweb.swplayer.online');
}

function isAdminUser(user) {
    if (!user) return false;
    if (user.isAdmin === true) return true;
    const email = String(user.email || '').trim().toLowerCase();
    return Boolean(email && DEFAULT_ADMIN_EMAILS.includes(email));
}

document.addEventListener("DOMContentLoaded", async () => {
    const urlParams = new URLSearchParams(window.location.search);
    const requestedView = urlParams.get('view');
    const stripeConnectResult = urlParams.get('stripe_connect');
    if (requestedView === 'profile' || requestedView === 'admin' || stripeConnectResult) {
        if (stripeConnectResult) {
            window.requestedConsoleView = 'profile';
            window.stripeConnectToast = stripeConnectResult === 'return'
                ? 'กำลังอัปเดตสถานะการเชื่อมต่อบัญชี Stripe ของคุณ...'
                : 'กรุณากดเชื่อมบัญชี Stripe ใหม่อีกครั้งเพื่อดำเนินการให้เสร็จ';
            urlParams.delete('stripe_connect');
        } else {
            window.requestedConsoleView = requestedView;
        }
        urlParams.delete('view');
        const nextSearch = urlParams.toString();
        window.history.replaceState({}, document.title, window.location.pathname + (nextSearch ? `?${nextSearch}` : ''));
    }

    if (window.VeloIDAuth) {
        const veloidOutcome = await window.VeloIDAuth.handleRedirectFallback();
        if (veloidOutcome && veloidOutcome.handled) {
            if (veloidOutcome.user) {
                showToast('ยินดีต้อนรับ ' + veloidOutcome.user.name);
            } else if (veloidOutcome.error) {
                showToast('⚠️ ' + veloidOutcome.error.message);
            }
            await checkLoginState();
            setupDragAndDrop('devApkPreviewBox', 'devApkInput', handleApkUpload);
            setupDragAndDrop('devScreenshotBox', 'devScreenshotInput', handleScreenshotUpload);
            setupDragAndDrop('devVideoBox', 'devVideoInput', handleVideoUpload);
            setupDragAndDrop('appIconPreview', 'appIconInput', handleAppIconUpload);
            return;
        }
    }

    const code = urlParams.get('code');

    if (code) {
        // ลบ code ออกจาก URL หลังได้มาแล้วเพื่อความสวยงาม
        window.history.replaceState({}, document.title, window.location.pathname);
        await processOAuthCode(code);
    } else {
        await checkLoginState();
    }

    // 🌟 ตั้งค่าระบบ Drag & Drop ลากวางไฟล์
    setupDragAndDrop('devApkPreviewBox', 'devApkInput', handleApkUpload);
    setupDragAndDrop('devScreenshotBox', 'devScreenshotInput', handleScreenshotUpload);
    setupDragAndDrop('devVideoBox', 'devVideoInput', handleVideoUpload);
    setupDragAndDrop('appIconPreview', 'appIconInput', handleAppIconUpload);
});

// 🌟 ฟังก์ชันดึงข้อมูลโปรไฟล์เดฟจาก Server เพื่อให้ล็อกอินเครื่องไหนข้อมูลก็ไม่หาย
async function fetchDevProfile(email) {
    if (!email) return null;
    if (isStaticConsoleHost()) {
        try {
            const local = localStorage.getItem('shenall_dev_profile_' + email);
            if (local) {
                const parsed = JSON.parse(local);
                if (parsed && parsed.brandName) {
                    window.currentDevProfile = parsed;
                    return parsed;
                }
            }
        } catch {}
        return null;
    }
    try {
        const res = await fetch(`${API_BASE_URL}/api/developers/${encodeURIComponent(email)}`);
        if (res.ok) {
            const data = await res.json();
            if (data && data.brandName) {
                localStorage.setItem('shenall_dev_profile_' + email, JSON.stringify(data));
                window.currentDevProfile = data;
                return data;
            }
        } else if (res.status === 404) {
            console.log('ยังไม่มีโปรไฟล์นักพัฒนาสำหรับอีเมลนี้ (ใหม่)');
            return null;
        }
    } catch (e) { console.error('Fetch dev profile error', e); }
    return null;
}

// 🌟 ฟังก์ชันซิงก์โปรไฟล์เดฟขึ้น Server (ชื่อ, ไอคอน, รายละเอียด)
async function syncDevProfileWithBackend(devProfile, email) {
    if (isStaticConsoleHost()) return;
    try {
        await fetch(`${API_BASE_URL}/api/developers/sync`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email, ...devProfile })
        });
    } catch (e) { console.error('Sync dev profile error', e); }
}

function escapeHtml(value) {
    if (value === null || value === undefined) return '';
    return String(value)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function showConfirmModal({ title = 'ยืนยันการทำรายการ', message = '', confirmText = 'ยืนยัน', cancelText = 'ยกเลิก', danger = false } = {}) {
    return new Promise((resolve) => {
        const old = document.getElementById('shenall-confirm-modal');
        if (old) old.remove();

        const modal = document.createElement('div');
        modal.id = 'shenall-confirm-modal';
        modal.className = 'fixed inset-0 bg-black/20 backdrop-blur-md z-200 flex items-center justify-center p-4';
        modal.innerHTML = `
            <div class="bg-white rounded-3xl shadow-2xl max-w-md w-full p-6 border border-gray-100">
                <div class="flex items-start space-x-3 mb-4">
                    <div class="w-10 h-10 rounded-full flex items-center justify-center shrink-0 text-lg ${danger ? 'bg-red-50 text-red-600' : 'bg-blue-50 text-blue-600'}">
                        ${danger ? '⚠️' : '❓'}
                    </div>
                    <div class="min-w-0">
                        <h3 class="text-base font-black text-gray-900">${escapeHtml(title)}</h3>
                        <p class="text-xs text-gray-600 mt-1.5 leading-relaxed">${escapeHtml(message).replace(/\n/g, '<br>')}</p>
                    </div>
                </div>
                <div class="flex space-x-3 mt-5">
                    <button type="button" id="shenall-confirm-cancel" class="flex-1 py-2.5 px-4 rounded-xl bg-gray-100 hover:bg-gray-200 text-gray-700 font-bold text-sm transition-colors">
                        ${escapeHtml(cancelText)}
                    </button>
                    <button type="button" id="shenall-confirm-ok" class="flex-1 py-2.5 px-4 rounded-xl text-white font-bold text-sm transition-colors shadow-sm ${danger ? 'bg-red-600 hover:bg-red-700' : 'bg-blue-600 hover:bg-blue-700'}">
                        ${escapeHtml(confirmText)}
                    </button>
                </div>
            </div>
        `;
        const finish = (val) => {
            modal.remove();
            resolve(val);
        };
        modal.addEventListener('click', (e) => {
            if (e.target === modal) finish(false);
        });
        document.body.appendChild(modal);
        const cancelBtn = document.getElementById('shenall-confirm-cancel');
        const okBtn = document.getElementById('shenall-confirm-ok');
        if (cancelBtn) cancelBtn.onclick = () => finish(false);
        if (okBtn) okBtn.onclick = () => finish(true);
    });
}

async function checkLoginState() {
    const userStr = localStorage.getItem('shenall_user');
    const logoutBtn = document.getElementById('console-logout-btn');
    const adminState = document.getElementById('console-state-admin');
    const guideState = document.getElementById('console-state-guide');
    const profileState = document.getElementById('console-state-profile');
    if (adminState) adminState.classList.add('hidden');
    if (guideState) guideState.classList.add('hidden');
    if (profileState) profileState.classList.add('hidden');
    ['console-state-step1', 'console-state-step2', 'console-state-step3', 'console-state-step4'].forEach((id) => {
        const el = document.getElementById(id);
        if (el) el.classList.add('hidden');
    });

    if (userStr) {
        const userData = JSON.parse(userStr);
        const isAdmin = isAdminUser(userData);
        if (isAdmin && !userData.isAdmin) {
            userData.isAdmin = true;
            try { localStorage.setItem('shenall_user', JSON.stringify(userData)); } catch {}
        }
        document.getElementById('console-state-login').classList.add('hidden');
        if (logoutBtn) logoutBtn.classList.remove('hidden');

        // 👑 เรียกใช้ปุ่มแอดมินทันทีหลังล็อกอิน
        renderAdminButton(isAdmin);

        // 🌟 ตรวจสอบโปรไฟล์จาก Server ก่อน
        let devProfile = await fetchDevProfile(userData.email);

        // ถ้าใน Server ไม่มี ให้เช็ก Local (Fallback)
        if (!devProfile) {
            try {
                const local = localStorage.getItem('shenall_dev_profile_' + userData.email);
                if (local) {
                    const parsed = JSON.parse(local);
                    if (parsed && parsed.brandName) devProfile = parsed;
                }
            } catch {}
        }

        if (devProfile && devProfile.brandName) {
            window.currentDevProfile = devProfile;
            updateDevProfileUI(devProfile, userData.name);

            document.getElementById('console-state-register-1').classList.add('hidden');
            document.getElementById('console-state-register-2').classList.add('hidden');
            if (window.requestedConsoleView === 'admin' && isAdmin) {
                window.requestedConsoleView = null;
                showAdminDashboard();
            } else if (window.requestedConsoleView === 'profile') {
                window.requestedConsoleView = null;
                await openDevProfile();
            } else {
                document.getElementById('console-state-dashboard').classList.remove('hidden');
                loadDeveloperApps(userData.email);
            }
        } else if (window.requestedConsoleView === 'admin' && isAdmin) {
            window.requestedConsoleView = null;
            updateDevProfileUI(null, userData.name);
            showAdminDashboard();
        } else {
            // ยังไม่เคยลงทะเบียน ให้ไปหน้าสมัครนักพัฒนา
            window.currentDevProfile = null;
            setDevRegisterFormMode(false);
            updateDevProfileUI(null, userData.name);
            document.getElementById('console-state-dashboard').classList.add('hidden');
            document.getElementById('console-state-register-2').classList.add('hidden');
            document.getElementById('console-state-register-1').classList.remove('hidden');
        }
    } else {
        window.currentDevProfile = null;
        if (logoutBtn) logoutBtn.classList.add('hidden');
        renderAdminButton(false);
        document.getElementById('console-state-login').classList.remove('hidden');
        document.getElementById('console-state-dashboard').classList.add('hidden');
        document.getElementById('console-state-register-1').classList.add('hidden');
        document.getElementById('console-state-register-2').classList.add('hidden');
    }
}

window.logoutConsole = function() {
    localStorage.removeItem('shenall_user');
    window.editingAppId = null;
    window.developerApps = [];
    window.currentDevProfile = null;
    window.isEditingDevProfile = false;
    const nameEl = document.getElementById('console-profile-name');
    const typeEl = document.getElementById('console-profile-type');
    const avatarEl = document.getElementById('console-profile-avatar');
    if (nameEl) nameEl.innerText = 'ชื่อนักพัฒนา';
    if (typeEl) typeEl.innerText = 'ประเภทบัญชี';
    if (avatarEl) avatarEl.innerHTML = '';
    checkLoginState();
    showToast('ออกจากระบบเรียบร้อยแล้ว');
};

function updateDevProfileUI(devProfile, fallbackName) {
    const nameEl = document.getElementById('console-profile-name');
    const typeEl = document.getElementById('console-profile-type');
    const avatarEl = document.getElementById('console-profile-avatar');
    const brandName = (devProfile && devProfile.brandName) || fallbackName || 'นักพัฒนา';
    if (nameEl) nameEl.innerText = brandName;
    if (typeEl) typeEl.innerText = (devProfile && devProfile.accountType) || 'บุคคลทั่วไป';
    if (avatarEl) {
        let userAvatar = '';
        try {
            const u = JSON.parse(localStorage.getItem('shenall_user') || '{}');
            if (u && typeof u.avatar === 'string' && /^https?:\/\//i.test(u.avatar)) userAvatar = u.avatar;
        } catch {}
        const logo = (devProfile && (devProfile.logoUrl || devProfile.logoBase64)) || userAvatar;
        const initial = escapeHtml(brandName.charAt(0).toUpperCase());
        if (logo) {
            avatarEl.innerHTML = `<img src="${escapeHtml(logo)}" class="w-full h-full object-cover" onerror="this.parentElement.textContent='${initial}'">`;
        } else {
            avatarEl.innerText = brandName.charAt(0).toUpperCase();
        }
    }
}

window.startNewAppFlow = function() {
    if (typeof window.resetAppForm === 'function') window.resetAppForm();
    goToConsoleStep1();
};

// 🌟 ฟังก์ชันจัดการปุ่มแอดมินให้แสดงผลข้างปุ่มคู่มือถาวร
function renderAdminButton(isAdmin) {
    let adminBtn = document.getElementById('admin-dashboard-btn');
    if (!isAdmin) {
        if (adminBtn) adminBtn.remove();
        return;
    }
    if (!adminBtn) {
        const nav = document.getElementById('console-nav-actions') || document.querySelector('nav .flex.items-center.space-x-4');
        if (nav) {
            adminBtn = document.createElement('button');
            adminBtn.id = 'admin-dashboard-btn';
            adminBtn.className = 'text-[11px] sm:text-xs font-bold text-red-600 bg-red-50 px-2.5 sm:px-3.5 py-1 sm:py-1.5 rounded-full hover:bg-red-100 transition-colors shadow-sm whitespace-nowrap shrink-0';
            adminBtn.innerText = '👑 แอดมิน';
            adminBtn.onclick = showAdminDashboard;
            nav.prepend(adminBtn);
        }
    }
}

function setDevRegisterFormMode(isEdit) {
    window.isEditingDevProfile = Boolean(isEdit);
    const title1 = document.getElementById('console-register-1-title');
    const sub1 = document.getElementById('console-register-1-subtitle');
    const back1 = document.getElementById('console-register-1-back');
    const title2 = document.getElementById('console-register-2-title');
    const submitBtn = document.getElementById('dev-register-submit-btn');
    const brandInput = document.getElementById('devBrandName');
    const typeRadios = document.getElementsByName('devAccountType');

    if (isEdit) {
        if (title1) title1.innerText = 'ประเภทบัญชีนักพัฒนา (ผูกถาวร)';
        if (sub1) sub1.innerText = 'ประเภทบัญชีนี้ถูกผูกไว้กับอีเมลของคุณแล้ว ไม่สามารถเปลี่ยนแปลงได้';
        if (back1) back1.classList.remove('hidden');
        if (title2) title2.innerText = 'แก้ไขข้อมูลติดต่อ / โลโก้ (ล็อกชื่อแบรนด์)';
        if (submitBtn) submitBtn.innerText = 'บันทึกการแก้ไขข้อมูล';
        if (brandInput) {
            brandInput.readOnly = true;
            brandInput.classList.add('bg-gray-100', 'text-gray-500', 'cursor-not-allowed');
            brandInput.title = 'ชื่อแบรนด์ถูกผูกถาวรกับบัญชีนี้แล้ว';
        }
        Array.from(typeRadios).forEach(r => { r.disabled = true; });
    } else {
        if (title1) title1.innerText = 'สมัครบัญชีนักพัฒนา';
        if (sub1) sub1.innerText = 'เลือกประเภทบัญชีของคุณเพื่อเริ่มต้นนำแอปขึ้นสโตร์ (ผูกถาวรหลังยืนยัน)';
        if (back1) back1.classList.add('hidden');
        if (title2) title2.innerText = 'ข้อมูลนักพัฒนา / แบรนด์';
        if (submitBtn) submitBtn.innerText = 'ยืนยันการสมัครบัญชี';
        if (brandInput) {
            brandInput.readOnly = false;
            brandInput.classList.remove('bg-gray-100', 'text-gray-500', 'cursor-not-allowed');
            brandInput.title = '';
        }
        Array.from(typeRadios).forEach(r => { r.disabled = false; });
    }
}

async function resolveCurrentDevProfile(user) {
    if (!user || !user.email) return null;
    if (window.currentDevProfile && window.currentDevProfile.brandName) {
        return window.currentDevProfile;
    }
    try {
        const cached = JSON.parse(localStorage.getItem('shenall_dev_profile_' + user.email) || 'null');
        if (cached && cached.brandName) {
            window.currentDevProfile = cached;
            return cached;
        }
    } catch {}
    return await fetchDevProfile(user.email);
}

// 🌟 แสดงหน้าโปรไฟล์นักพัฒนาที่เคยสมัครไว้ (แทนการเด้งเข้าหน้าสมัครใหม่)
window.openDevProfile = async function() {
    const userStr = localStorage.getItem('shenall_user');
    if (!userStr) {
        showToast('กรุณาเข้าสู่ระบบก่อนดูโปรไฟล์');
        return;
    }
    const user = JSON.parse(userStr);
    const profile = await resolveCurrentDevProfile(user);

    if (!profile) {
        setDevRegisterFormMode(false);
        document.querySelectorAll('[id^="console-state-"]').forEach(el => el.classList.add('hidden'));
        document.getElementById('console-state-register-1').classList.remove('hidden');
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
    }

    const brand = profile.brandName || user.name || 'นักพัฒนา';
    const accountType = profile.accountType || 'บุคคลทั่วไป';
    const email = profile.email || user.email || '-';
    const website = (profile.website || '').trim();
    const address = (profile.address || '').trim();
    const userAvatar = (user && typeof user.avatar === 'string' && /^https?:\/\//i.test(user.avatar)) ? user.avatar : '';
    const logo = profile.logoUrl || profile.logoBase64 || userAvatar || '';
    const initial = escapeHtml(brand.charAt(0).toUpperCase());

    const logoEl = document.getElementById('dev-profile-view-logo');
    if (logoEl) {
        if (logo) {
            logoEl.innerHTML = `<img src="${escapeHtml(logo)}" class="w-full h-full object-cover" onerror="this.parentElement.textContent='${initial}'">`;
        } else {
            logoEl.textContent = brand.charAt(0).toUpperCase();
        }
    }

    const brandEl = document.getElementById('dev-profile-view-brand');
    const typeBadgeEl = document.getElementById('dev-profile-view-type');
    const accountTypeEl = document.getElementById('dev-profile-view-account-type');
    const emailEl = document.getElementById('dev-profile-view-email');
    const websiteEl = document.getElementById('dev-profile-view-website');
    const addressEl = document.getElementById('dev-profile-view-address');
    const appsCountEl = document.getElementById('dev-profile-view-apps-count');
    const payoutChannelEl = document.getElementById('dev-profile-view-payout-channel');
    const payoutNumberEl = document.getElementById('dev-profile-view-payout-number');
    const payoutHolderEl = document.getElementById('dev-profile-view-payout-holder');

    if (brandEl) brandEl.innerText = brand;
    if (typeBadgeEl) typeBadgeEl.innerText = accountType;
    if (accountTypeEl) accountTypeEl.innerText = accountType;
    if (emailEl) emailEl.innerText = email;
    if (addressEl) addressEl.innerText = address || 'ยังไม่ได้ระบุ';
    if (websiteEl) {
        if (website && /^https?:\/\/.+/i.test(website)) {
            websiteEl.innerHTML = `<a href="${escapeHtml(website)}" target="_blank" rel="noopener noreferrer" class="text-blue-600 hover:underline">${escapeHtml(website)}</a>`;
        } else {
            websiteEl.innerText = website || 'ยังไม่ได้ระบุ';
        }
    }

    const pNum = (profile.payoutAccountNumber || '').trim();
    const pMethod = profile.payoutMethod === 'bank' ? 'bank' : (pNum ? 'promptpay' : '');
    const pBank = (profile.payoutBankName || '').trim();
    const pHolder = (profile.payoutAccountName || '').trim();
    if (payoutChannelEl && payoutNumberEl && payoutHolderEl) {
        if (pNum) {
            payoutChannelEl.innerText = pMethod === 'bank' ? (pBank || 'บัญชีธนาคาร') : 'PromptPay (พร้อมเพย์)';
            payoutNumberEl.innerText = `เลขบัญชี / พร้อมเพย์: ${pNum}`;
            payoutHolderEl.innerText = pHolder ? `ชื่อบัญชี: ${pHolder}` : '';
        } else {
            payoutChannelEl.innerText = 'ยังไม่ได้ผูกบัญชีรับเงิน (กรุณากดตั้งค่าเพื่อรับรายได้)';
            payoutNumberEl.innerText = '';
            payoutHolderEl.innerText = '';
        }
    }

    let appsCount = Array.isArray(window.developerApps) ? window.developerApps.length : 0;
    if (!Array.isArray(window.developerApps)) {
        try {
            const appsRes = await fetch(`${API_BASE_URL}/api/apps`, { cache: 'no-store' });
            if (appsRes && appsRes.ok) {
                const allApps = await appsRes.json();
                appsCount = allApps.filter(a => a.developerEmail === user.email).length;
            }
        } catch {}
    }
    if (appsCountEl) appsCountEl.innerText = `แอปในค่ายที่เผยแพร่/รออนุมัติ: ${appsCount} รายการ`;

    loadDeveloperPayoutHistory(user.email);
    loadDeveloperStripeStatus(user.email);

    document.querySelectorAll('[id^="console-state-"]').forEach(el => el.classList.add('hidden'));
    const profileSection = document.getElementById('console-state-profile');
    if (profileSection) profileSection.classList.remove('hidden');
    window.scrollTo({ top: 0, behavior: 'smooth' });
    if (window.stripeConnectToast) {
        const msg = window.stripeConnectToast;
        window.stripeConnectToast = null;
        showToast(msg);
    }
};

async function loadDeveloperStripeStatus(email) {
    const badge = document.getElementById('dev-stripe-status-badge');
    const desc = document.getElementById('dev-stripe-status-desc');
    const btn = document.getElementById('dev-stripe-connect-btn');
    if (!badge || !desc || !btn || !email) return;
    try {
        const res = await fetch(`${API_BASE_URL}/api/developers/stripe/status?email=${encodeURIComponent(email)}`, { cache: 'no-store' });
        if (!res.ok) return;
        const d = await res.json();
        if (!d.stripeConfigured) {
            badge.className = 'text-[10px] px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 font-bold';
            badge.innerText = 'รอแอดมินเปิด Stripe';
            desc.innerText = 'เมื่อแอดมินใส่ STRIPE_SECRET_KEY บนเซิร์ฟเวอร์แล้ว จะเชื่อมบัญชีรับเงินอัตโนมัติได้ทันที';
            btn.disabled = true;
            btn.className = 'px-3.5 py-2 bg-gray-300 text-gray-600 text-xs font-bold rounded-xl shrink-0 cursor-not-allowed';
            return;
        }
        btn.disabled = false;
        btn.className = 'px-3.5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold rounded-xl shrink-0 cursor-pointer transition-colors';
        if (d.status === 'active' || d.payoutsEnabled) {
            badge.className = 'text-[10px] px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-bold';
            badge.innerText = 'เชื่อมต่อแล้ว';
            desc.innerText = `พร้อมรับโอนรายได้อัตโนมัติผ่าน Stripe (${d.accountId || ''})`;
            btn.innerText = 'อัปเดตข้อมูล Stripe';
        } else if (d.connected) {
            badge.className = 'text-[10px] px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 font-bold';
            badge.innerText = 'รอยืนยันข้อมูล';
            desc.innerText = 'กรุณากดดำเนินการยืนยันตัวตนกับ Stripe ให้เสร็จเพื่อเปิดรับโอนอัตโนมัติ';
            btn.innerText = 'ยืนยันต่อบน Stripe';
        } else {
            badge.className = 'text-[10px] px-2 py-0.5 rounded-full bg-gray-100 text-gray-600 font-bold';
            badge.innerText = 'ยังไม่เชื่อมต่อ';
            desc.innerText = 'เชื่อมบัญชี Stripe เพื่อรับโอนส่วนแบ่งรายได้ (85%) จากสโตร์อัตโนมัติ';
            btn.innerText = 'เชื่อมบัญชี Stripe';
        }
    } catch {}
}

window.startDeveloperStripeConnect = async function() {
    const userStr = localStorage.getItem('shenall_user');
    const user = userStr ? JSON.parse(userStr) : null;
    if (!user || !user.email) {
        showToast('กรุณาเข้าสู่ระบบบัญชีผู้พัฒนาก่อน');
        return;
    }
    const btn = document.getElementById('dev-stripe-connect-btn');
    const orig = btn ? btn.innerText : '';
    if (btn) { btn.disabled = true; btn.innerText = 'กำลังสร้างลิงก์...'; }
    try {
        const prof = window.currentDevProfile || {};
        const res = await fetch(`${API_BASE_URL}/api/developers/stripe/connect`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email: user.email, brandName: prof.brandName || user.name || '' }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data.url) throw new Error(data.error || 'สร้างลิงก์เชื่อมบัญชี Stripe ไม่สำเร็จ');
        window.location.href = data.url;
    } catch (err) {
        const msg = (err && err.message) ? err.message : 'เชื่อม Stripe ไม่สำเร็จ';
        const badge = document.getElementById('dev-stripe-status-badge');
        const desc = document.getElementById('dev-stripe-status-desc');
        if (badge) {
            badge.className = 'text-[10px] px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 font-bold';
            badge.innerText = 'ยังเชื่อมไม่สำเร็จ';
        }
        if (desc) {
            desc.className = 'text-[11px] text-amber-800 mt-1 leading-relaxed';
            desc.innerText = msg;
        }
        showToast('❌ ' + msg);
        if (btn) { btn.disabled = false; btn.innerText = orig; }
    }
};

window.toggleDevPayoutBankField = function() {
    const methodEl = document.getElementById('devPayoutMethod');
    const bankGroup = document.getElementById('devPayoutBankGroup');
    const numLabel = document.getElementById('devPayoutNumberLabel');
    const numInput = document.getElementById('devPayoutAccountNumber');
    if (!methodEl) return;
    const isBank = methodEl.value === 'bank';
    if (bankGroup) bankGroup.classList.toggle('hidden', !isBank);
    if (numLabel) numLabel.innerText = isBank ? 'เลขที่บัญชีธนาคาร' : 'เบอร์ PromptPay / เลขบัตรประชาชน';
    if (numInput) numInput.placeholder = isBank ? 'เช่น 123-4-56789-0' : 'เช่น 0812345678';
};

async function loadDeveloperPayoutHistory(email) {
    const listEl = document.getElementById('dev-payout-history-list');
    const badgeEl = document.getElementById('dev-payout-total-badge');
    if (!listEl) return;
    if (!email || isStaticConsoleHost()) {
        listEl.innerHTML = '<div class="text-xs text-gray-400 bg-gray-50 rounded-xl p-4 text-center">ยังไม่มีรายการโอนเงินเข้าบัญชี</div>';
        if (badgeEl) badgeEl.innerText = 'รับแล้ว ฿0';
        return;
    }
    try {
        const res = await fetch(`${API_BASE_URL}/api/payouts?email=${encodeURIComponent(email)}`, { cache: 'no-store' });
        if (!res.ok) throw new Error('Load payouts failed');
        const payouts = await res.json();
        const total = Array.isArray(payouts) ? payouts.reduce((s, p) => s + Number(p.amount || 0), 0) : 0;
        if (badgeEl) badgeEl.innerText = `รับแล้ว ฿${total.toLocaleString()}`;
        if (!Array.isArray(payouts) || payouts.length === 0) {
            listEl.innerHTML = '<div class="text-xs text-gray-400 bg-gray-50 rounded-xl p-4 text-center">ยังไม่มีรายการโอนเงินเข้าบัญชี</div>';
            return;
        }
        listEl.innerHTML = payouts.map(p => {
            const dateStr = p.paidAt ? new Date(p.paidAt).toLocaleString('th-TH', { dateStyle: 'medium', timeStyle: 'short' }) : '-';
            const slipBtn = p.slipUrl
                ? `<button type="button" onclick="openPayoutSlipModal('${escapeHtml(p.slipUrl)}')" class="text-[11px] font-bold text-blue-600 bg-blue-50 border border-blue-200 px-2.5 py-1 rounded-lg hover:bg-blue-100 shrink-0">🧾 ดูสลิป</button>`
                : '';
            return `
                <div class="p-3.5 rounded-2xl border border-emerald-100 bg-emerald-50/40 flex items-center justify-between gap-3 text-xs">
                    <div class="min-w-0">
                        <div class="font-bold text-gray-900">โอนเข้า ${escapeHtml(p.payoutBankName || 'PromptPay')} (${escapeHtml(p.payoutAccountNumber || '-')})</div>
                        <div class="text-[11px] text-gray-500 mt-0.5">${escapeHtml(dateStr)}${p.note ? ` • ${escapeHtml(p.note)}` : ''}</div>
                    </div>
                    <div class="flex items-center gap-2 shrink-0">
                        <span class="font-mono font-black text-emerald-700">+฿${Number(p.amount || 0).toLocaleString()}</span>
                        ${slipBtn}
                    </div>
                </div>
            `;
        }).join('');
    } catch {
        listEl.innerHTML = '<div class="text-xs text-gray-400 bg-gray-50 rounded-xl p-4 text-center">ไม่สามารถโหลดประวัติการรับเงินได้</div>';
    }
}

window.openPayoutSlipModal = function(url) {
    const modal = document.getElementById('payoutSlipModal');
    const img = document.getElementById('payoutSlipPreviewImg');
    if (!modal || !img || !url) return;
    img.src = url;
    modal.classList.remove('hidden');
    modal.classList.add('flex');
};

window.closePayoutSlipModal = function() {
    const modal = document.getElementById('payoutSlipModal');
    if (!modal) return;
    modal.classList.add('hidden');
    modal.classList.remove('flex');
};

window.backToDashboardFromProfile = function() {
    const userStr = localStorage.getItem('shenall_user');
    if (!userStr) {
        checkLoginState();
        return;
    }
    const user = JSON.parse(userStr);
    document.querySelectorAll('[id^="console-state-"]').forEach(el => el.classList.add('hidden'));
    document.getElementById('console-state-dashboard').classList.remove('hidden');
    loadDeveloperApps(user.email);
    window.scrollTo({ top: 0, behavior: 'smooth' });
};

// 🌟 เข้าสู่โหมดแก้ไขข้อมูลนักพัฒนาจากหน้าโปรไฟล์
window.openEditDevProfileForm = async function() {
    const userStr = localStorage.getItem('shenall_user');
    if (!userStr) return;
    const user = JSON.parse(userStr);
    const profile = await resolveCurrentDevProfile(user);

    if (profile) {
        document.getElementById('devBrandName').value = profile.brandName || '';
        document.getElementById('devAddress').value = profile.address || '';
        document.getElementById('devWebsite').value = profile.website || '';
        const methodEl = document.getElementById('devPayoutMethod');
        const bankEl = document.getElementById('devPayoutBankName');
        const accNumEl = document.getElementById('devPayoutAccountNumber');
        const accNameEl = document.getElementById('devPayoutAccountName');
        if (methodEl) methodEl.value = profile.payoutMethod === 'bank' ? 'bank' : 'promptpay';
        if (bankEl && profile.payoutBankName) bankEl.value = profile.payoutBankName;
        if (accNumEl) accNumEl.value = profile.payoutAccountNumber || '';
        if (accNameEl) accNameEl.value = profile.payoutAccountName || '';
        if (typeof window.toggleDevPayoutBankField === 'function') window.toggleDevPayoutBankField();
        const logoInput = document.getElementById('devLogoInput');
        if (logoInput) logoInput.value = '';

        const typeRadios = document.getElementsByName('devAccountType');
        if (profile.accountType === 'องค์กร' && typeRadios[1]) typeRadios[1].checked = true;
        else if (profile.accountType === 'บริษัท' && typeRadios[2]) typeRadios[2].checked = true;
        else if (typeRadios[0]) typeRadios[0].checked = true;

        const preview = document.getElementById('devLogoPreview');
        const logo = profile.logoUrl || profile.logoBase64;
        window.currentDevLogoUrl = profile.logoUrl || null;
        if (logo && preview) {
            preview.innerHTML = `<img src="${escapeHtml(logo)}" class="w-full h-full object-cover" onerror="this.parentElement.innerHTML='<span class=\\'text-[10px] text-red-500 font-bold text-center px-1\\'>รูปหาย<br>อัปใหม่</span>'">`;
            preview.classList.add('border-blue-400', 'bg-white');
        }

        setDevRegisterFormMode(true);
        document.querySelectorAll('[id^="console-state-"]').forEach(el => el.classList.add('hidden'));
        document.getElementById('console-state-register-2').classList.remove('hidden');
        showToast('ประเภทบัญชีและชื่อแบรนด์ผูกถาวรแล้ว แก้ไขได้เฉพาะโลโก้ ที่อยู่ และเว็บไซต์');
        window.scrollTo({ top: 0, behavior: 'smooth' });
    } else {
        setDevRegisterFormMode(false);
        document.querySelectorAll('[id^="console-state-"]').forEach(el => el.classList.add('hidden'));
        document.getElementById('console-state-register-1').classList.remove('hidden');
    }
};

// คงชื่อฟังก์ชันเดิมไว้เพื่อความเข้ากันได้ -> กดโปรไฟล์ให้แสดงหน้าโปรไฟล์ที่เคยสมัครไว้ก่อนเสมอ
window.editDevProfile = function() {
    window.openDevProfile();
};

window.loginWithVeloID = function() {
    if (!window.VeloIDAuth) {
        showToast('⚠️ ระบบ VeloID กำลังโหลด กรุณาลองอีกครั้ง');
        return;
    }
    window.VeloIDAuth.loginWithPopup({
        onProgress: (msg) => showToast(msg),
        onSuccess: async (user) => {
            showToast('ยินดีต้อนรับ ' + (user.name || 'VeloID User'));
            await checkLoginState();
        },
        onError: (err) => {
            console.warn('VeloID login notice:', err && err.message ? err.message : err);
            showToast('⚠️ ' + (err && err.message ? err.message : 'เข้าสู่ระบบด้วย VeloID ไม่สำเร็จ'));
        },
    });
};

function loginWithChatchat() {
    window.loginWithVeloID();
}

async function processOAuthCode(code) {
    showToast('กำลังยืนยันตัวตน...');
    try {
        const response = await fetch(`${API_BASE_URL}/api/oauth/callback`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ code, redirect_uri: REDIRECT_URI })
        });
        if (!response.ok) {
            const errData = await response.json();
            throw new Error(errData.details || errData.error || 'Login failed');
        }
        const data = await response.json();
        if (data.success && data.user) {
            localStorage.setItem('shenall_user', JSON.stringify(data.user));
            showToast('ยินดีต้อนรับ ' + data.user.name);
            await checkLoginState(); // ต้องรอให้ checkLoginState ทำงานเสร็จ
        }
    } catch (error) {
        console.error('OAuth Error:', error);
        showToast('เกิดข้อผิดพลาดในการเข้าสู่ระบบ');
        await checkLoginState(); // ต้องรอให้ checkLoginState ทำงานเสร็จ
    }
}

function goToDevRegisterStep1() {
    document.getElementById('console-state-register-2').classList.add('hidden');
    document.getElementById('console-state-register-1').classList.remove('hidden');
    window.scrollTo({ top: 0, behavior: 'smooth' });
}

function goToDevRegisterStep2() {
    document.getElementById('console-state-register-1').classList.add('hidden');
    document.getElementById('console-state-register-2').classList.remove('hidden');
    window.scrollTo({ top: 0, behavior: 'smooth' });
}

async function completeDevRegistration() {
    const userStr = localStorage.getItem('shenall_user');
    if (!userStr) return;
    const user = JSON.parse(userStr);

    const brandName = document.getElementById('devBrandName').value.trim();
    const address = document.getElementById('devAddress').value.trim();
    const website = document.getElementById('devWebsite').value.trim();

    if (!brandName) return showToast('กรุณากรอกชื่อแบรนด์ / ผู้พัฒนา');
    if (!address) return showToast('กรุณากรอกที่อยู่สำหรับการติดต่อ');
    if (website && !/^https?:\/\/.+/i.test(website)) {
        return showToast('เว็บไซต์ต้องขึ้นต้นด้วย http:// หรือ https://');
    }

    const submitBtn = document.querySelector('#console-state-register-2 button[onclick="completeDevRegistration()"]');
    const origText = submitBtn ? submitBtn.innerText : '';
    if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.innerText = 'กำลังบันทึกข้อมูล...';
    }

    try {
        // อัปโหลดโลโก้ขึ้น R2/Proxy ก่อนซิงก์
        let logoUrl = window.currentDevLogoUrl || null;
        const logoInput = document.getElementById('devLogoInput');
        if (logoInput && logoInput.files && logoInput.files[0]) {
            showToast('กำลังปรับขนาดและอัปโหลดโลโก้...');
            const optimizedLogo = await optimizeImageForUpload(logoInput.files[0], 512, 500 * 1024);
            const uploadedLogo = await uploadToR2(optimizedLogo, null, 3, null);
            if (!uploadedLogo) {
                showToast('❌ อัปโหลดโลโก้ไม่สำเร็จ กรุณาลองใหม่อีกครั้ง');
                return;
            }
            logoUrl = uploadedLogo;
        }

        const existingProfile = window.currentDevProfile && window.currentDevProfile.brandName ? window.currentDevProfile : null;
        let accountType = 'บุคคลทั่วไป';
        const typeRadios = document.getElementsByName('devAccountType');
        if (typeRadios[1] && typeRadios[1].checked) accountType = 'องค์กร';
        else if (typeRadios[2] && typeRadios[2].checked) accountType = 'บริษัท';

        const payoutMethod = document.getElementById('devPayoutMethod')?.value === 'bank' ? 'bank' : 'promptpay';
        const payoutBankName = payoutMethod === 'bank'
            ? (document.getElementById('devPayoutBankName')?.value || 'บัญชีธนาคาร')
            : 'PromptPay';
        const payoutAccountNumber = (document.getElementById('devPayoutAccountNumber')?.value || '').trim();
        const payoutAccountName = (document.getElementById('devPayoutAccountName')?.value || '').trim();

        const devProfile = {
            email: user.email,
            brandName: existingProfile ? existingProfile.brandName : brandName,
            accountType: existingProfile ? (existingProfile.accountType || accountType) : accountType,
            address,
            website,
            logoUrl,
            payoutMethod: payoutAccountNumber ? payoutMethod : (existingProfile?.payoutMethod || ''),
            payoutBankName: payoutAccountNumber ? payoutBankName : (existingProfile?.payoutBankName || ''),
            payoutAccountNumber: payoutAccountNumber || (existingProfile?.payoutAccountNumber || ''),
            payoutAccountName: payoutAccountName || (existingProfile?.payoutAccountName || ''),
            locked: true,
            registeredAt: (existingProfile && existingProfile.registeredAt) || new Date().toISOString()
        };

        const wasEditingProfile = Boolean(window.isEditingDevProfile || existingProfile);
        localStorage.setItem('shenall_dev_profile_' + user.email, JSON.stringify(devProfile));
        window.currentDevProfile = devProfile;
        await syncDevProfileWithBackend(devProfile, user.email);
        updateDevProfileUI(devProfile, user.name);
        setDevRegisterFormMode(false);
        if (wasEditingProfile) {
            await openDevProfile();
        } else {
            await checkLoginState();
        }
        showToast('บันทึกข้อมูลและซิงก์บัญชีนักพัฒนาสำเร็จ!');
    } finally {
        if (submitBtn) {
            submitBtn.disabled = false;
            submitBtn.innerText = origText;
        }
    }
}

window.syncAppTypeToCategory = function(appType) {
    const categorySelect = document.getElementById('devAppCategory');
    if (!categorySelect) return;
    if (appType === 'เกม') {
        categorySelect.value = 'เกม';
    } else if (categorySelect.value === 'เกม') {
        categorySelect.value = 'แอปพลิเคชัน';
    }
    if (typeof window.updateSubCategoryOptions === 'function') {
        window.updateSubCategoryOptions();
    }
};

function goToConsoleStep1() {
    document.getElementById('console-state-dashboard').classList.add('hidden');
    document.getElementById('console-state-step2').classList.add('hidden');
    document.getElementById('console-state-step3').classList.add('hidden');
    document.getElementById('console-state-step4').classList.add('hidden');
    const adminState = document.getElementById('console-state-admin');
    if (adminState) adminState.classList.add('hidden');
    document.getElementById('console-state-step1').classList.remove('hidden');
    window.scrollTo({ top: 0, behavior: 'smooth' });
}

function goToConsoleStep2() {
    const appName = document.getElementById('devAppName')?.value.trim();
    if (!appName) {
        showToast('กรุณากรอกชื่อแอปพลิเคชัน');
        document.getElementById('devAppName')?.focus();
        return;
    }

    const isPaid = document.getElementById('pricePaid')?.checked;
    if (isPaid) {
        const priceVal = parseFloat(document.getElementById('devAppPriceValue')?.value || '');
        if (isNaN(priceVal) || priceVal < 1) {
            showToast('กรุณากำหนดราคาแอปอย่างน้อย ฿1.00');
            document.getElementById('devAppPriceValue')?.focus();
            return;
        }
    }

    const contactInput = document.getElementById('devContactEmail');
    if (contactInput && !contactInput.value.trim()) {
        try {
            const user = JSON.parse(localStorage.getItem('shenall_user') || 'null');
            if (user && user.email) contactInput.value = user.email;
        } catch (e) {}
    }

    document.getElementById('console-state-step1').classList.add('hidden');
    document.getElementById('console-state-step3').classList.add('hidden');
    document.getElementById('console-state-step2').classList.remove('hidden');
    window.scrollTo({ top: 0, behavior: 'smooth' });
}

function goToConsoleStep3() {
    const contactEmail = document.getElementById('devContactEmail')?.value.trim() || '';
    if (!contactEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contactEmail)) {
        showToast('กรุณากรอกอีเมลติดต่อที่ถูกต้อง');
        document.getElementById('devContactEmail')?.focus();
        return;
    }

    const shortDesc = document.getElementById('devAppShortDesc')?.value.trim() || '';
    const fullDesc = document.getElementById('devAppFullDesc')?.value.trim() || '';
    if (!shortDesc && !fullDesc) {
        showToast('กรุณากรอกคำอธิบายแอปพลิเคชัน');
        document.getElementById('devAppShortDesc')?.focus();
        return;
    }

    document.getElementById('console-state-step2').classList.add('hidden');
    document.getElementById('console-state-step4').classList.add('hidden');
    document.getElementById('console-state-step3').classList.remove('hidden');
    window.scrollTo({ top: 0, behavior: 'smooth' });
}

function goToConsoleStep4() {
    const checkedAges = document.querySelectorAll('input[name="targetAge"]:checked');
    if (!checkedAges || checkedAges.length === 0) {
        showToast('กรุณาเลือกกลุ่มอายุเป้าหมายอย่างน้อย 1 กลุ่ม');
        return;
    }

    const privacyUrl = document.getElementById('devPrivacyPolicyUrl')?.value.trim() || '';
    if (privacyUrl && !/^https?:\/\/.+/i.test(privacyUrl)) {
        showToast('ลิงก์นโยบายความเป็นส่วนตัวต้องขึ้นต้นด้วย http:// หรือ https://');
        document.getElementById('devPrivacyPolicyUrl')?.focus();
        return;
    }

    const appName = document.getElementById('devAppName').value.trim() || 'แอปพลิเคชันใหม่';
    document.getElementById('displayDevAppName').innerText = appName;
    document.getElementById('console-state-step3').classList.add('hidden');
    document.getElementById('console-state-step4').classList.remove('hidden');
    window.scrollTo({ top: 0, behavior: 'smooth' });
}

// 🌟 ระบบแสดงหน้าคู่มือการใช้งาน
async function loadGuideRules() {
    const box = document.getElementById('console-rules-container');
    if (!box) return;
    try {
        const isStatic = isStaticConsoleHost();
        let res = isStatic ? null : await fetch(`${API_BASE_URL}/api/rules`).catch(() => null);
        if (!res || !res.ok) {
            res = await fetch('./asset/data/rules_catalog.json');
        }
        if (!res.ok) throw new Error('Failed to load rules');
        const data = await res.json();
        const rules = Array.isArray(data.rules) ? data.rules : [];
        const penalties = Array.isArray(data.penalties) ? data.penalties : [];
        const sevClass = (sev) => sev === 'critical'
            ? 'bg-red-100 text-red-700'
            : (sev === 'high' ? 'bg-orange-100 text-orange-700' : 'bg-amber-100 text-amber-800');
        box.innerHTML = `
            <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
                ${rules.map(r => `
                    <div class="p-3.5 rounded-xl border border-gray-200 bg-gray-50">
                        <div class="flex items-center justify-between gap-2 mb-1">
                            <span class="font-bold text-xs text-gray-900">${escapeHtml(r.code)}: ${escapeHtml(r.title)}</span>
                            <span class="text-[10px] font-bold px-2 py-0.5 rounded-full ${sevClass(r.severity)}">${escapeHtml(r.severity)}</span>
                        </div>
                        <p class="text-xs text-gray-600 leading-relaxed">${escapeHtml(r.detail)}</p>
                    </div>
                `).join('')}
            </div>
            <div class="bg-red-50/60 border border-red-200 rounded-2xl p-4 space-y-2.5">
                <h4 class="text-xs font-black text-red-900 uppercase tracking-wider">⚖️ บทลงโทษผู้สร้างเมื่อกระทำผิด</h4>
                ${penalties.map(p => `
                    <div class="bg-white rounded-xl p-3 border border-red-100">
                        <div class="font-bold text-xs text-red-700">${escapeHtml(p.level)}</div>
                        <div class="text-[11px] text-gray-600 mt-0.5"><strong>ความผิด:</strong> ${escapeHtml(p.triggers)}</div>
                        <div class="text-[11px] text-gray-900 mt-0.5"><strong>การลงโทษ:</strong> ${escapeHtml(p.action)}</div>
                    </div>
                `).join('')}
            </div>
        `;
    } catch (e) {
        box.innerHTML = '<div class="text-xs text-red-500">ไม่สามารถโหลดกฎมาตรฐานได้</div>';
    }
}

function showGuidePage() {
    document.querySelectorAll('[id^="console-state-"]').forEach(el => el.classList.add('hidden'));
    const adminState = document.getElementById('console-state-admin');
    if (adminState) adminState.classList.add('hidden');
    document.getElementById('console-state-guide').classList.remove('hidden');
    loadGuideRules();
    window.scrollTo({ top: 0, behavior: 'smooth' });
}
function hideGuidePage() {
    document.getElementById('console-state-guide').classList.add('hidden');
    checkLoginState(); // กลับไปหน้า Dashboard หรือ Login ตามสถานะปัจจุบัน
}

// 🌟 บีบอัด/ปรับขนาดรูปภาพ (ไอคอน/โลโก้/สกรีนช็อต) ให้ไม่เกินโควต้าฐานข้อมูลถาวร (<= 700KB)
async function optimizeImageForUpload(file, maxDim = 512, maxBytes = 550 * 1024) {
    if (!file || !file.type || !file.type.startsWith('image/')) return file;
    if ((file.type === 'image/svg+xml' || file.type === 'image/gif') && file.size <= maxBytes) return file;

    const loadImage = (f) => new Promise((resolve, reject) => {
        const url = URL.createObjectURL(f);
        const img = new Image();
        img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
        img.onerror = (err) => { URL.revokeObjectURL(url); reject(err); };
        img.src = url;
    });

    const canvasToBlob = (canvas, type, quality) => new Promise((resolve) => {
        canvas.toBlob((blob) => resolve(blob), type, quality);
    });

    try {
        const img = await loadImage(file);
        const origW = img.naturalWidth || img.width || maxDim;
        const origH = img.naturalHeight || img.height || maxDim;

        // ถ้ารูปเล็กอยู่แล้วและขนาดไม่เกินเป้า ใช้ไฟล์เดิมได้เลย
        if (file.size <= maxBytes && origW <= maxDim && origH <= maxDim) {
            return file;
        }

        let targetMax = maxDim;
        const qualities = [0.9, 0.8, 0.68, 0.55];
        const baseName = (file.name || 'image').replace(/\.[^.]+$/, '');

        for (let pass = 0; pass < 3; pass++) {
            const scale = Math.min(1, targetMax / Math.max(origW, origH));
            const w = Math.max(1, Math.round(origW * scale));
            const h = Math.max(1, Math.round(origH * scale));

            const canvas = document.createElement('canvas');
            canvas.width = w;
            canvas.height = h;
            const ctx = canvas.getContext('2d');
            if (!ctx) return file;
            ctx.clearRect(0, 0, w, h);
            ctx.drawImage(img, 0, 0, w, h);

            for (const q of qualities) {
                const webpBlob = await canvasToBlob(canvas, 'image/webp', q);
                if (webpBlob && webpBlob.size <= maxBytes) {
                    return new File([webpBlob], `${baseName}.webp`, { type: 'image/webp', lastModified: Date.now() });
                }
            }
            targetMax = Math.max(256, Math.round(targetMax * 0.72));
        }

        return file;
    } catch (err) {
        console.warn('optimizeImageForUpload skipped:', err);
        return file;
    }
}

// 🌟 ระบบอัปโหลดไฟล์ตรงไปที่ Cloudflare R2 (รองรับระบบหั่นไฟล์อัตโนมัติ)
async function uploadToR2(file, progressCallback, retries = 3, logsBox = null) {
    const CHUNK_SIZE = 10 * 1024 * 1024; // กำหนดขนาดก้อนละ 10MB

    // 🌟 ถ้าไฟล์เล็กกว่า 10MB ใช้วิธีอัปโหลดก้อนเดียวจบ (เร็วและประหยัด API กว่า)
    if (file.size < CHUNK_SIZE) {
        return await uploadSingleFile(file, progressCallback, retries, logsBox);
    }

    // 🌟 ถ้าไฟล์ใหญ่กว่า 10MB สลับไปใช้ระบบหั่นไฟล์ (Multipart Upload)
    return await uploadMultipartFile(file, progressCallback, CHUNK_SIZE, logsBox);
}

async function uploadViaProxy(file, progressCallback, logsBox) {
    const proxyUrl = `${API_BASE_URL}/api/upload/proxy?filename=${encodeURIComponent(file.name)}&contentType=${encodeURIComponent(file.type || 'application/octet-stream')}`;
    if (logsBox) {
        logsBox.insertAdjacentHTML('beforeend', `<div class="text-cyan-300">[Proxy] กำลังอัปโหลดผ่านเซิร์ฟเวอร์ตัวกลาง: ${escapeHtml(file.name)}</div>`);
        logsBox.scrollTop = logsBox.scrollHeight;
    }
    return new Promise((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.open('PUT', proxyUrl, true);
        xhr.setRequestHeader('Content-Type', file.type || 'application/octet-stream');
        xhr.upload.onprogress = (e) => {
            if (e.lengthComputable && progressCallback) {
                progressCallback(e.loaded / e.total);
            }
        };
        xhr.onload = () => {
            if (xhr.status >= 200 && xhr.status < 300) {
                try {
                    const data = JSON.parse(xhr.responseText);
                    if (data && data.publicUrl) return resolve(data.publicUrl);
                } catch (e) {}
                reject(new Error('Invalid proxy upload response'));
            } else {
                reject(new Error(`Proxy upload failed (${xhr.status})`));
            }
        };
        xhr.onerror = () => reject(new Error('Proxy network error'));
        xhr.send(file);
    });
}

async function uploadSingleFile(file, progressCallback, retries, logsBox) {
    try {
        let logId = `uploadTimeLog_${Date.now()}`;
        if (logsBox) {
            logsBox.insertAdjacentHTML('beforeend', `<div class="text-blue-300">[Upload] เริ่มต้นอัปโหลดไฟล์ (ก้อนเดียว): ${escapeHtml(file.name)} (${(file.size / (1024 * 1024)).toFixed(2)} MB)</div>`);
            logsBox.insertAdjacentHTML('beforeend', `<div id="${logId}" class="text-cyan-300 mb-1">[Status] กำลังประเมินเวลาอัปโหลด...</div>`);
            logsBox.scrollTop = logsBox.scrollHeight;
        }
        const res = await fetch(`${API_BASE_URL}/api/r2-presigned-url`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ filename: file.name, contentType: file.type || 'application/octet-stream' })
        });
        if (!res.ok) throw new Error("ไม่สามารถเตรียมช่องทางอัปโหลดที่ปลอดภัยได้");
        const { signedUrl, publicUrl } = await res.json();

        try {
            return await new Promise((resolve, reject) => {
                const xhr = new XMLHttpRequest();
                xhr.open('PUT', signedUrl, true);
                xhr.setRequestHeader('Content-Type', file.type || 'application/octet-stream');

                let startTime = Date.now();
                xhr.upload.onprogress = (e) => {
                    if (e.lengthComputable) {
                        let progress = e.loaded / e.total;
                        if (progressCallback) progressCallback(progress);

                        if (logsBox && progress > 0.01) {
                            let elapsedTime = (Date.now() - startTime) / 1000;
                            if (elapsedTime > 0.5) {
                                let speed = (e.loaded / 1024 / 1024) / elapsedTime;
                                let remainingTime = Math.max(0, (elapsedTime / progress) - elapsedTime);
                                let el = document.getElementById(logId);
                                if (el) el.innerText = `[Status] อัปโหลด: ${Math.round(progress * 100)}% | ความเร็ว: ${speed.toFixed(1)} MB/s | เวลาเหลือประมาณ: ${Math.ceil(remainingTime)} วิ`;
                            }
                        }
                    }
                };
                xhr.onload = () => {
                    let el = document.getElementById(logId);
                    if (el && xhr.status >= 200 && xhr.status < 300) el.innerText = `[Status] อัปโหลดเสร็จสมบูรณ์ 100%`;
                    if (xhr.status >= 200 && xhr.status < 300) resolve(publicUrl); else reject(new Error(`Upload failed (${xhr.status})`));
                };
                xhr.onerror = () => reject(new Error("Network error"));
                xhr.send(file);
            });
        } catch (directErr) {
            // ถ้าส่งตรงไป R2 แล้วติด CORS/Network error ให้สลับไปใช้ Proxy อัตโนมัติ (ไม่เกิน 45MB)
            if (/^https?:\/\//i.test(signedUrl) && file.size <= 45 * 1024 * 1024) {
                if (logsBox) {
                    logsBox.insertAdjacentHTML('beforeend', `<div class="text-yellow-400">[Fallback] อัปโหลดตรงไม่สำเร็จ (${escapeHtml(directErr.message)}) สลับไปใช้ Proxy...</div>`);
                    logsBox.scrollTop = logsBox.scrollHeight;
                }
                const proxiedUrl = await uploadViaProxy(file, progressCallback, logsBox);
                let el = document.getElementById(logId);
                if (el) el.innerText = `[Status] อัปโหลดผ่าน Proxy เสร็จสมบูรณ์ 100%`;
                return proxiedUrl;
            }
            throw directErr;
        }
    } catch (error) {
        if (retries > 0) {
            if (progressCallback) progressCallback(0);
            const retryMsg = `[Retry] สัญญาณขัดข้อง กำลังพยายามเชื่อมต่อใหม่... (เหลืออีก ${retries} ครั้ง)`;
            console.log(retryMsg);
            if (logsBox) {
                logsBox.insertAdjacentHTML('beforeend', `<div class="text-orange-400">${retryMsg}</div>`);
                logsBox.scrollTop = logsBox.scrollHeight;
            }
            return await uploadSingleFile(file, progressCallback, retries - 1, logsBox);
        }
        return null;
    }
}

async function uploadMultipartFile(file, progressCallback, chunkSize, logsBox) {
    try {
        let logId = `uploadTimeLog_${Date.now()}`;
        const logMsg = `[Multipart] เริ่มต้นอัปโหลดแบบหั่นไฟล์: ${file.name} (${(file.size / (1024*1024)).toFixed(2)} MB)`;
        console.log(logMsg);
        if (logsBox) {
            logsBox.insertAdjacentHTML('beforeend', `<div class="text-purple-300">${logMsg}</div>`);
            logsBox.insertAdjacentHTML('beforeend', `<div id="${logId}" class="text-cyan-300 mb-1">[Status] กำลังประเมินเวลาอัปโหลด...</div>`);
            logsBox.scrollTop = logsBox.scrollHeight;
        }
        
        let uploadId, key;
        const totalParts = Math.ceil(file.size / chunkSize);
        let parts = [];
        let uploadedBytes = 0;
        let startPartNumber = 1;

        // 🌟 เช็คว่ามีไฟล์ค้างอัปโหลดอยู่หรือไม่ (ระบบ Resume)
        const savedStateStr = localStorage.getItem('shenall_ongoing_upload');
        let savedState = null;
        if (savedStateStr) {
            try { savedState = JSON.parse(savedStateStr); } catch (e) {}
        }

        if (savedState && savedState.filename === file.name && savedState.size === file.size && savedState.uploadId) {
            uploadId = savedState.uploadId;
            key = savedState.key;
            parts = savedState.parts || [];
            uploadedBytes = savedState.uploadedBytes || 0;
            startPartNumber = parts.length + 1;
            
            const resumeMsg = `[System] 🔄 พบเซสชันค้างอัปโหลด! กำลังดำเนินการต่อจากก้อนที่ ${startPartNumber}/${totalParts}...`;
            console.log(resumeMsg);
            if (logsBox) {
                logsBox.insertAdjacentHTML('beforeend', `<div class="text-orange-400 font-bold">${resumeMsg}</div>`);
                logsBox.scrollTop = logsBox.scrollHeight;
            }
            
            // อัปเดต progress เริ่มต้น
            if (progressCallback && file.size > 0) {
                progressCallback(uploadedBytes / file.size);
            }
        } else {
            // 1. ขอ UploadId จาก Server ครั้งแรก
            const startRes = await fetch(`${API_BASE_URL}/api/upload/start`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ filename: file.name, contentType: file.type || 'application/octet-stream' })
            });
            if (!startRes.ok) throw new Error("Failed to start multipart upload");
            const startData = await startRes.json();
            uploadId = startData.uploadId;
            key = startData.key;
        }

        let startTime = Date.now();
        let startingBytes = uploadedBytes; // 🌟 เก็บ bytes เริ่มต้นของ session นี้

        // 2. หั่นไฟล์แล้วทยอยส่งทีละก้อน
        for (let partNumber = startPartNumber; partNumber <= totalParts; partNumber++) {
            const start = (partNumber - 1) * chunkSize;
            const end = Math.min(start + chunkSize, file.size);
            const blob = file.slice(start, end); // 🌟 หั่นไฟล์ (Slice)

            // ขอใบอนุญาตสำหรับก้อนปัจจุบัน
            const partRes = await fetch(`${API_BASE_URL}/api/upload/presign-part`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ key, uploadId, partNumber })
            });
            if (!partRes.ok) throw new Error(`Failed to get URL for part ${partNumber}`);
            const { signedUrl } = await partRes.json();

            // อัปโหลดก้อนนี้ (มีระบบ Retry รายก้อน + Proxy Fallback ถ้าติด CORS)
            let etag = null;
            let attempts = 3;
            while (attempts > 0) {
                try {
                    etag = await new Promise((resolve, reject) => {
                        const xhr = new XMLHttpRequest();
                        xhr.open('PUT', signedUrl, true);
                        
                        xhr.upload.onprogress = (e) => {
                            if (e.lengthComputable) {
                                let totalLoaded = uploadedBytes + e.loaded;
                                let progress = totalLoaded / file.size;
                                if (progressCallback) progressCallback(progress);
                                
                                if (logsBox && progress > 0.01) {
                                    let elapsedTime = (Date.now() - startTime) / 1000;
                                    if (elapsedTime > 0.5) {
                                        let bytesInThisSession = totalLoaded - startingBytes;
                                        let currentSpeed = (bytesInThisSession / 1024 / 1024) / elapsedTime;
                                        let remainingBytes = file.size - totalLoaded;
                                        let remainingTime = currentSpeed > 0 ? (remainingBytes / 1024 / 1024) / currentSpeed : 0;
                                        let el = document.getElementById(logId);
                                        if (el) el.innerText = `[Status] อัปโหลด: ${Math.round(progress * 100)}% | ความเร็ว: ${currentSpeed.toFixed(1)} MB/s | เวลาเหลือประมาณ: ${Math.ceil(remainingTime)} วิ`;
                                    }
                                }
                            }
                        };
                        
                        xhr.onload = () => {
                            if (xhr.status >= 200 && xhr.status < 300) {
                                resolve(xhr.getResponseHeader('ETag') || xhr.getResponseHeader('etag') || `part-${partNumber}`);
                            } else {
                                reject(new Error(`Part upload failed (${xhr.status})`));
                            }
                        };
                        xhr.onerror = () => reject(new Error("Network error"));
                        xhr.send(blob);
                    });
                    break; // สำเร็จแล้วออกจากลูป
                } catch (err) {
                    if (/^https?:\/\//i.test(signedUrl)) {
                        try {
                            const proxyPartUrl = `${API_BASE_URL}/api/upload/proxy-part?key=${encodeURIComponent(key)}&uploadId=${encodeURIComponent(uploadId)}&partNumber=${partNumber}`;
                            const proxyRes = await fetch(proxyPartUrl, {
                                method: 'PUT',
                                headers: { 'Content-Type': 'application/octet-stream' },
                                body: blob
                            });
                            if (proxyRes.ok) {
                                const proxyData = await proxyRes.json();
                                etag = proxyData.etag || `part-${partNumber}`;
                                uploadedBytes += 0; // counted below
                                if (progressCallback) progressCallback((uploadedBytes + blob.size) / file.size);
                                break;
                            }
                        } catch (proxyPartErr) {
                            console.warn(`Proxy part ${partNumber} fallback failed:`, proxyPartErr);
                        }
                    }
                    console.error(`Error uploading part ${partNumber}:`, err);
                    attempts--;
                    if (attempts === 0) throw new Error(`Failed to upload part ${partNumber} completely.`);
                    const retryMsg = `[Retry] เน็ตหลุด กำลังส่งก้อนที่ ${partNumber} ใหม่อีกครั้ง...`;
                    console.log(retryMsg);
                    if (logsBox) {
                        logsBox.insertAdjacentHTML('beforeend', `<div class="text-orange-400">${retryMsg}</div>`);
                        logsBox.scrollTop = logsBox.scrollHeight;
                    }
                }
            }

            // เก็บ ETag และ PartNumber ไว้ส่งให้คลาวด์ประกอบไฟล์
            parts.push({ ETag: String(etag || `part-${partNumber}`).replace(/"/g, ''), PartNumber: partNumber });
            uploadedBytes += blob.size;
            
            // 🌟 บันทึกสถานะการอัปโหลดลง LocalStorage
            localStorage.setItem('shenall_ongoing_upload', JSON.stringify({
                filename: file.name,
                size: file.size,
                uploadId,
                key,
                parts,
                uploadedBytes,
                context: window.currentUploadContext || 'new' // 🌟 เก็บด้วยว่ากำลังอัปโหลดแบบไหน (แอปใหม่ หรือ อัปเดต)
            }));
        }

        let el = document.getElementById(logId);
        if (el) el.innerText = `[Status] อัปโหลดเสร็จสมบูรณ์ 100%`;

        const completeMsg = `[Multipart] ส่งครบทุกก้อนแล้ว แจ้งคลาวด์ให้ประกอบร่างไฟล์...`;
        console.log(completeMsg);
        if (logsBox) {
            logsBox.insertAdjacentHTML('beforeend', `<div class="text-purple-300">${completeMsg}</div>`);
            logsBox.scrollTop = logsBox.scrollHeight;
        }

        // 3. สั่งให้ R2 ประกอบไฟล์ก้อนเล็กๆ ทั้งหมดเข้าด้วยกัน
        const completeRes = await fetch(`${API_BASE_URL}/api/upload/complete`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ key, uploadId, parts })
        });
        if (!completeRes.ok) throw new Error("Failed to complete multipart upload");
        const { publicUrl } = await completeRes.json();
        
        // 🌟 อัปโหลดเสร็จสมบูรณ์ เคลียร์สถานะทิ้ง
        localStorage.removeItem('shenall_ongoing_upload');

        return publicUrl;

    } catch (error) {
        console.error("Multipart Upload Error:", error);
        localStorage.removeItem('shenall_ongoing_upload');
        if (file.size <= 55 * 1024 * 1024) {
            try {
                if (logsBox) {
                    logsBox.insertAdjacentHTML('beforeend', `<div class="text-yellow-400">[Fallback] Multipart ขัดข้อง สลับไปอัปโหลดผ่าน Proxy...</div>`);
                    logsBox.scrollTop = logsBox.scrollHeight;
                }
                const proxiedUrl = await uploadViaProxy(file, progressCallback, logsBox);
                return proxiedUrl;
            } catch (proxyErr) {
                console.error("Proxy fallback error:", proxyErr);
            }
        }
        return null;
    }
}

async function startShenallAIScan() {
    const apkInput = document.getElementById('devApkInput');
    if (!apkInput.files || apkInput.files.length === 0) {
        showToast('กรุณาเลือกไฟล์ APK หรือ AAB ในกล่องอัปโหลดก่อนครับ');
        return;
    }
    const file = apkInput.files[0];

    // 🌟 ดึงค่าเปอร์เซ็นต์ที่ผู้ใช้แจ้งไว้
    const isFree = document.getElementById('priceFree') ? document.getElementById('priceFree').checked : true;
    const iapDeductionEl = document.querySelector('input[name="iapDeduction"]:checked');
    const declaredIap = isFree ? (iapDeductionEl ? parseInt(iapDeductionEl.value) : 0) : 15;

    const modal = document.getElementById('aiScanModal');
    const content = document.getElementById('aiScanModalContent');
    const progressBar = document.getElementById('aiScanProgress');
    const percentText = document.getElementById('aiScanPercentage');
    const statusText = document.getElementById('aiScanStatus');
    const logsBox = document.getElementById('aiScanLogs');
    
    // ลบปุ่ม retry เก่าถ้ามี
    const oldRetryBtn = document.getElementById('retryActionBtnContainer');
    if (oldRetryBtn) oldRetryBtn.remove();

    progressBar.style.width = '0%';
    percentText.innerText = '0%';
    statusText.innerText = 'กำลังอัปโหลดไฟล์เพื่อส่งตรวจสอบ...';
    statusText.className = 'text-base text-blue-300 mb-8 ai-scanning';
    logsBox.innerHTML = '<div class="text-gray-400">[System] เตรียมช่องทางการอัปโหลดไฟล์...</div>';

    modal.classList.remove('hidden');
    modal.classList.add('flex');
    setTimeout(() => { modal.classList.remove('opacity-0'); content.classList.remove('scale-95'); }, 10);

    window.currentUploadContext = 'new'; // 🌟 บันทึกบริบทว่าเป็นการสร้างแอปใหม่

    try {
        statusText.innerText = 'กำลังเตรียมช่องทางอัปโหลดที่ปลอดภัย...';

        // 🌟 ขั้นตอนที่ 1: ขอสิทธิ์และอัปโหลดขึ้นระบบจัดเก็บที่ปลอดภัย
        const apkUrl = await uploadToR2(file, (progress) => {
            let percent = Math.round(progress * 40); 
            progressBar.style.width = percent + '%';
            percentText.innerText = percent + '%';
            statusText.innerText = `กำลังอัปโหลดไฟล์อย่างปลอดภัย: ${Math.round(progress * 100)}%`;
        }, 3, logsBox);

        if (!apkUrl) throw new Error("อัปโหลดไฟล์ไม่สำเร็จ");
                
        logsBox.insertAdjacentHTML('beforeend', `<div class="text-green-400">[Upload] อัปโหลดไฟล์เสร็จสมบูรณ์ 100%</div>`);
        logsBox.insertAdjacentHTML('beforeend', `<div class="text-blue-300">[System] อัปโหลดขึ้นระบบจัดเก็บปลอดภัยสำเร็จ! ส่งต่อให้ AI สแกน...</div>`);
        logsBox.scrollTop = logsBox.scrollHeight;
                statusText.innerText = 'AI กำลังวิเคราะห์ซอร์สโค้ดและมัลแวร์ (ขั้นที่ 2/2)...';
                progressBar.style.width = '45%';
                percentText.innerText = '45%';

            // 🌟 ขั้นตอนที่ 2: สั่งให้ Server โหลดไฟล์จาก URL ลงไปสแกน
            fetch(`${API_BASE_URL}/api/scan-apk`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    apkUrl: apkUrl,
                    originalname: file.name,
                    size: file.size,
                    declaredIap: declaredIap
                })
            })
            .then(res => res.json().then(data => ({ status: res.status, body: data })))
            .then(({ status, body }) => {
                if (status === 200) {
                    const result = body;
            
            // กรอก Package Name ให้แบบอัตโนมัติ!
            if(result.appInfo && result.appInfo.package) {
                document.getElementById('devAppPackage').value = result.appInfo.package;
            }
            // เติมเวอร์ชันแอปให้อัตโนมัติ!
            if(result.appInfo && result.appInfo.versionName) {
                if(document.getElementById('devAppVersion')) document.getElementById('devAppVersion').value = result.appInfo.versionName;
            }

            logsBox.insertAdjacentHTML('beforeend', `<div id="scanTimeLog" class="text-cyan-300 mb-1">[Status] กำลังเริ่มตรวจหาไวรัสและข้อมูลเท็จ...</div>`);

            let logIndex = 0;
            let scanStartTime = Date.now();

            const logInterval = setInterval(() => {
                if (logIndex < result.logs.length) {
                    const logMsg = result.logs[logIndex];
                    let logColor = "text-green-400";
                    if (logMsg.includes("[Warning]") || logMsg.includes("⚠️") || logMsg.includes("🚨") || logMsg.includes("ไม่แน่ใจ")) logColor = "text-red-400 font-bold";
                    if (logMsg.includes("[Error]") || logMsg.includes("[Penalty]")) logColor = "text-red-500 font-black";
                    if (logMsg.includes("[System]") || logMsg.includes("[Info]")) logColor = "text-blue-300";
                    if (logMsg.includes("[Download]")) logColor = "text-purple-300";
                    
                    logsBox.insertAdjacentHTML('beforeend', `<div class="${logColor} mb-1">${logMsg}</div>`);
                    logsBox.scrollTop = logsBox.scrollHeight; // เลื่อนลงล่างอัตโนมัติ
                    
                    // ปรับเปอร์เซ็นต์หลอดตามจำนวนบรรทัดของ Log
                    let simulatedPercent = 45 + Math.round(((logIndex + 1) / result.logs.length) * 55);
                    progressBar.style.width = simulatedPercent + '%';
                    percentText.innerText = simulatedPercent + '%';
                    
                    // 🌟 Update Scan ETA
                    let elapsedScanTime = (Date.now() - scanStartTime) / 1000;
                    let scanProgress = (logIndex + 1) / result.logs.length;
                    let remainingScanTime = Math.max(0, (elapsedScanTime / scanProgress) - elapsedScanTime);
                    let scanTimeLog = document.getElementById('scanTimeLog');
                    if (scanTimeLog) scanTimeLog.innerText = `[Status] ตรวจหาไวรัสและข้อมูลเท็จ: ${Math.round(scanProgress * 100)}% | เวลาเหลือประมาณ: ${Math.ceil(remainingScanTime)} วิ`;

                    logIndex++;
                } else {
                    clearInterval(logInterval);
                    
                    let scanTimeLog = document.getElementById('scanTimeLog');
                    if (scanTimeLog) scanTimeLog.innerText = `[Status] ตรวจหาไวรัสและข้อมูลเท็จเสร็จสมบูรณ์ 100%`;
                    
                    statusText.className = 'text-base text-green-400 font-bold mb-8';
                    statusText.innerText = 'แกะไฟล์และตรวจสอบเสร็จสิ้น! กำลังอัปโหลดสื่อ...';

                    // 🌟 ถ้ามีค่าปรับ แจ้งเตือนชัดเจนในกล่อง Log และ Toast (หลีกเลี่ยง window.alert ใน iframe)
                    let nextDelay = 1000;
                    if (result.penalty > 0) {
                        nextDelay = 2500;
                        logsBox.insertAdjacentHTML('beforeend', `<div class="text-red-400 font-bold bg-red-950/60 p-2 rounded border border-red-500/40 mt-1">🚨 Shenall Guard AI: พบระบบชำระเงินในแอป แต่แจ้งไว้ ${declaredIap}% จึงปรับส่วนแบ่งเป็น ${result.finalIapFee}% (รวมค่าปรับ ${result.penalty}%)</div>`);
                        logsBox.scrollTop = logsBox.scrollHeight;
                        showToast(`⚠️ ปรับส่วนแบ่ง IAP เป็น ${result.finalIapFee}% ตามที่ AI ตรวจพบ`);
                    }

                    setTimeout(() => {
                        uploadMediaAndSave(modal, content, statusText, logsBox, result.apkUrl, result.apkSize, result.finalIapFee);
                    }, nextDelay);
                }
            }, 350); // 🌟 ดีเลย์การปริ้นท์ล็อกบรรทัดละ 0.35 วินาที ทำให้ดูเหมือน AI กำลังสแกนโค้ดจริง
                } else {
                    statusText.innerText = '❌ ตรวจสอบไม่ผ่าน หรือไฟล์พัง';
                    statusText.className = 'text-base text-red-400 font-bold mb-8';
                    logsBox.insertAdjacentHTML('beforeend', `<div class="text-red-400">[Error] ${escapeHtml(body.error || 'Scan failed')}</div>`);
                    showRetryButtons(modal, content, startShenallAIScan);
                }
            })
            .catch(err => {
                statusText.innerText = '❌ การเชื่อมต่อล้มเหลว (Timeout)';
                statusText.className = 'text-base text-red-400 font-bold mb-8';
                logsBox.insertAdjacentHTML('beforeend', `<div class="text-red-400">[Error] ไม่สามารถสแกนไฟล์ได้ อาจเกิดจาก Timeout ของ Server</div>`);
                logsBox.scrollTop = logsBox.scrollHeight;
                showRetryButtons(modal, content, startShenallAIScan);
            });
    } catch (err) {
        statusText.innerText = '❌ เน็ตหลุด หรือ อัปโหลดไฟล์ล้มเหลว';
        statusText.className = 'text-base text-red-400 font-bold mb-8';
        logsBox.insertAdjacentHTML('beforeend', `<div class="text-red-400">[Error] ${escapeHtml(err.message)}</div>`);
        logsBox.scrollTop = logsBox.scrollHeight;
        showRetryButtons(modal, content, startShenallAIScan);
    }
}

async function uploadMediaAndSave(modal, content, statusText, logsBox, apkUrl, apkSize, finalIapFee) {
    const logoInput = document.getElementById('appIconInput');
    const screenshotInput = document.getElementById('devScreenshotInput');
    const videoInput = document.getElementById('devVideoInput');

    let logoUrl = null;
    let screenshotUrls = (window.editingAppId && Array.isArray(window.screenshotsToKeep)) ? [...window.screenshotsToKeep] : [];
    let videoUrl = null;

    // 1. อัปโหลดรูปภาพไอคอนแอป (ย่อ/บีบอัดให้อัตโนมัติเพื่อบันทึกลงฐานข้อมูลถาวรได้)
    if (logoInput && logoInput.files.length > 0) {
        const optimizedIcon = await optimizeImageForUpload(logoInput.files[0], 512, 500 * 1024);
        logoUrl = await uploadToR2(optimizedIcon, null, 3, logsBox);
        if (!logoUrl && logsBox) {
            logsBox.insertAdjacentHTML('beforeend', `<div class="text-yellow-400">[Warning] อัปโหลดไอคอนแอปไม่สำเร็จ (ใช้ค่าเดิม/ไอคอนเริ่มต้นแทน)</div>`);
        }
    }

    // 2. อัปโหลดภาพสกรีนช็อตทั้งหมด
    if (screenshotInput && screenshotInput.files.length > 0) {
        for (let i = 0; i < screenshotInput.files.length; i++) {
            const optimizedShot = await optimizeImageForUpload(screenshotInput.files[i], 1280, 600 * 1024);
            const url = await uploadToR2(optimizedShot, null, 3, logsBox);
            if (url) {
                screenshotUrls.push(url);
            } else if (logsBox) {
                logsBox.insertAdjacentHTML('beforeend', `<div class="text-yellow-400">[Warning] อัปโหลดสกรีนช็อตภาพที่ ${i + 1} ไม่สำเร็จ</div>`);
            }
        }
    }

    // 3. อัปโหลดวิดีโอตัวอย่าง
    if (videoInput && videoInput.files.length > 0) {
        videoUrl = await uploadToR2(videoInput.files[0], null, 3, logsBox);
        if (!videoUrl && logsBox) {
            logsBox.insertAdjacentHTML('beforeend', `<div class="text-yellow-400">[Warning] อัปโหลดวิดีโอตัวอย่างไม่สำเร็จ</div>`);
        }
    }

    statusText.innerText = '✅ อัปโหลดสำเร็จ! กำลังบันทึกข้อมูลลงฐานข้อมูล...';

    saveAppToFirestore(logoUrl, screenshotUrls, videoUrl, apkUrl, apkSize, finalIapFee).then((savedResult) => {
        if (savedResult) {
            const wasEditing = Boolean(window.editingAppId);
            const aiApproved = savedResult && savedResult.status === 'approved';
            const aiRejected = savedResult && savedResult.status === 'rejected';
            if (aiApproved) {
                logsBox.insertAdjacentHTML('beforeend', `<div class="text-green-400 font-bold">[AI Manager] อนุมัติแอปขึ้นสโตร์อัตโนมัติแล้ว: ${escapeHtml(savedResult.aiReview?.summary || '')}</div>`);
            } else if (aiRejected) {
                logsBox.insertAdjacentHTML('beforeend', `<div class="text-red-400 font-bold">[AI Manager] ไม่ผ่านเกณฑ์: ${escapeHtml(savedResult.rejectionReason || '')}</div>`);
            } else {
                logsBox.insertAdjacentHTML('beforeend', `<div class="text-blue-300">[Database] App saved to database successfully.</div>`);
            }
            logsBox.scrollTop = logsBox.scrollHeight;
            setTimeout(() => {
                modal.classList.add('opacity-0');
                content.classList.add('scale-95');
                setTimeout(() => {
                    modal.classList.add('hidden');
                    modal.classList.remove('flex');

                    document.getElementById('console-state-step4').classList.add('hidden');
                    document.getElementById('console-state-dashboard').classList.remove('hidden');
                    const userStr = localStorage.getItem('shenall_user');
                    if (userStr) loadDeveloperApps(JSON.parse(userStr).email);

                    if (typeof window.resetAppForm === 'function') window.resetAppForm();

                    if (aiApproved) {
                        showToast('🤖 AI Manager อนุมัติแอปของคุณขึ้น Store เรียบร้อยแล้ว!');
                    } else if (aiRejected) {
                        showToast('🤖 AI Manager แจ้งแก้ไขข้อมูลแอปก่อนเผยแพร่');
                    } else {
                        showToast(wasEditing ? 'อัปเดตแอปพลิเคชันเรียบร้อยแล้ว!' : 'แอปของคุณถูกส่งตรวจสอบและบันทึกเรียบร้อยแล้ว!');
                    }
                }, 300);
            }, 1200);
        } else {
            statusText.innerText = '❌ เกิดข้อผิดพลาดในการเชื่อมต่อฐานข้อมูล';
            statusText.className = 'text-base text-red-400 font-bold mb-8';
            showRetryButtons(modal, content, () => uploadMediaAndSave(modal, content, statusText, logsBox, apkUrl, apkSize, finalIapFee));
        }
    });
}

function showToast(message) {
    const toast = document.getElementById('toastNotification');
    toast.innerText = message;
    toast.classList.remove('opacity-0');
    setTimeout(() => { toast.classList.add('opacity-0'); }, 3000);
}

// 🌟 ระบบจัดการหมวดหมู่ย่อยอัตโนมัติ (Dev Feature)
window.updateSubCategoryOptions = function() {
    const category = document.getElementById('devAppCategory').value;
    const container = document.getElementById('subCategoryContainer');
    const subSelect = document.getElementById('devAppSubCategory');
    const label = document.getElementById('subCategoryLabel');

    const gameGenres = ["แอ็กชัน", "ผจญภัย", "อาร์เคด", "บอร์ดเกม", "การ์ดเกม", "แคชชวล", "การศึกษา", "ปริศนา", "แข่งรถ", "RPG", "จำลองสถานการณ์", "กีฬา", "กลยุทธ์"];
    const toolTypes = ["การปรับแต่งส่วนตัว", "การเพิ่มประสิทธิภาพ", "การจัดการระบบ", "การติดต่อสื่อสาร", "การถ่ายภาพและวิดีโอ", "ความปลอดภัย", "พยากรณ์อากาศ", "ข่าวสาร"];

    subSelect.innerHTML = "";
    
    if (category === "เกม") {
        container.classList.remove('hidden');
        label.innerText = "แนวเกม (Genre) *";
        gameGenres.forEach(genre => {
            subSelect.innerHTML += `<option value="${genre}">${genre}</option>`;
        });
    } else if (category === "เครื่องมือ") {
        container.classList.remove('hidden');
        label.innerText = "ประเภทเครื่องมือ *";
        toolTypes.forEach(type => {
            subSelect.innerHTML += `<option value="${type}">${type}</option>`;
        });
    } else {
        container.classList.add('hidden');
        subSelect.innerHTML = `<option value="">ไม่มี</option>`;
    }
};

// 🌟 ฟังก์ชันเขียนข้อมูลเข้า Firebase Firestore
async function saveAppToFirestore(logoUrl, screenshotUrls, videoUrl, apkUrl, apkSize, finalIapFee) {
    const name = document.getElementById('devAppName').value.trim() || 'แอปพลิเคชันใหม่';
    const language = document.getElementById('devAppLanguage')?.value || 'ไทย (th-TH)';
    const categorySelect = document.getElementById('devAppCategory');
    const category = categorySelect ? categorySelect.value : 'แอปพลิเคชัน';
    const subSelect = document.getElementById('devAppSubCategory');
    const subCategory = subSelect ? subSelect.value : '';

    const shortDesc = document.getElementById('devAppShortDesc')?.value.trim() || '';
    const fullDesc = document.getElementById('devAppFullDesc')?.value.trim() || '';
    const contactEmail = document.getElementById('devContactEmail')?.value.trim() || '';

    const targetAgeGroups = Array.from(document.querySelectorAll('input[name="targetAge"]:checked')).map(el => el.value);
    const hasAdsEl = document.querySelector('input[name="hasAds"]:checked');
    const hasAds = hasAdsEl ? hasAdsEl.value === 'true' : false;
    const privacyPolicyUrl = document.getElementById('devPrivacyPolicyUrl')?.value.trim() || '';

    const isUniversalApk = Boolean(document.getElementById('isUniversalApk')?.checked);
    const androidVersion = document.getElementById('devMinAndroid')?.value || '8.0 ขึ้นไป';
    const supportedDevices = Array.from(document.querySelectorAll('input[name="supportedDevice"]:checked')).map(el => el.value);

    // 🌟 ดึงข้อมูลแอปเดิมมาเตรียมไว้ (กรณีที่เป็นการแก้ไขข้อมูล)
    const existingApp = window.editingAppId && window.developerApps ? window.developerApps.find(a => a.id === window.editingAppId) : null;

    let bgClass = existingApp ? existingApp.bgClass : "";
    if (!bgClass) {
        const bgClasses = [
            "bg-linear-to-br from-blue-500 to-purple-600",
            "bg-linear-to-br from-gray-700 to-red-600",
            "bg-linear-to-br from-green-400 to-teal-500",
            "bg-linear-to-br from-pink-500 to-orange-400",
            "bg-linear-to-br from-yellow-400 to-orange-500"
        ];
        bgClass = bgClasses[Math.floor(Math.random() * bgClasses.length)];
    }

    let icon = existingApp ? existingApp.icon : "📱";
    if (!existingApp) {
        if (category === "เกม") icon = "🎮";
        else if (category === "เครื่องมือ") icon = "⚙️";
        else if (category === "บันเทิง") icon = "🎬";
        else if (category === "การศึกษา") icon = "📚";
        else if (category === "ธุรกิจ") icon = "💼";
    }

    const userStr = localStorage.getItem('shenall_user');
    const user = userStr ? JSON.parse(userStr) : { name: "Shenall Studio", email: "dev@shenall.store" };

    const devProfileStr = localStorage.getItem('shenall_dev_profile_' + user.email);
    const devProfile = devProfileStr ? JSON.parse(devProfileStr) : {};
    const developerName = devProfile.brandName || user.name;

    // 🌟 ดึงข้อมูลราคาแอปและ In-App Purchases
    const isFree = document.getElementById('priceFree') ? document.getElementById('priceFree').checked : true;
    const iapDeductionEl = document.querySelector('input[name="iapDeduction"]:checked');
    const iapDeduction = iapDeductionEl ? parseInt(iapDeductionEl.value) : 0;
    const appPrice = !isFree && document.getElementById('devAppPriceValue') ? parseFloat(document.getElementById('devAppPriceValue').value) : 0;

    // ถ้ากำลังแก้ไขแอปที่เคยถูก rejected ให้ส่งกลับเป็น pending เพื่อขอตรวจสอบใหม่
    const nextStatus = existingApp
        ? (existingApp.status === 'rejected' ? 'pending' : existingApp.status)
        : 'pending';

    const resolvedScreenshots = window.editingAppId
        ? (screenshotUrls || [])
        : ((screenshotUrls && screenshotUrls.length > 0) ? screenshotUrls : []);

    const appData = {
        name: name,
        language: language,
        icon: icon,
        iconUrl: logoUrl || (existingApp ? existingApp.iconUrl : ""),
        screenshotUrls: resolvedScreenshots,
        videoUrl: videoUrl || (existingApp ? existingApp.videoUrl : ""),
        apkUrl: apkUrl || (existingApp ? existingApp.apkUrl : ""),
        size: apkSize ? (apkSize / (1024 * 1024)).toFixed(1) + " MB" : (existingApp ? existingApp.size : "0 MB"),
        package: document.getElementById('devAppPackage') ? document.getElementById('devAppPackage').value.trim() : (existingApp ? existingApp.package : ""),
        version: document.getElementById('devAppVersion') ? document.getElementById('devAppVersion').value.trim() : (existingApp ? existingApp.version : '1.0.0'),
        developer: developerName,
        developerEmail: user.email,
        contactEmail: contactEmail || user.email,
        priceType: isFree ? 'free' : 'paid',
        price: isFree ? 0 : (isNaN(appPrice) ? 0 : appPrice),
        iapFeePercent: finalIapFee !== undefined && finalIapFee !== null ? finalIapFee : (isFree ? iapDeduction : 15),
        shortDescription: shortDesc,
        fullDescription: fullDesc,
        description: fullDesc || shortDesc || (existingApp ? existingApp.description : "แอปพลิเคชันใหม่บน Shenall Store"),
        targetAgeGroups: targetAgeGroups,
        hasAds: hasAds,
        privacyPolicyUrl: privacyPolicyUrl,
        isUniversalApk: isUniversalApk,
        androidVersion: androidVersion,
        supportedDevices: supportedDevices,
        rating: existingApp ? existingApp.rating : "0.0",
        category: category,
        subCategory: subCategory,
        bgClass: bgClass,
        timestamp: new Date().toISOString(),
        status: nextStatus,
        ...(nextStatus === 'pending' ? { rejectionReason: '' } : {})
    };

    try {
        const url = window.editingAppId ? `${API_BASE_URL}/api/apps/${window.editingAppId}` : `${API_BASE_URL}/api/apps`;
        const method = window.editingAppId ? 'PUT' : 'POST';

        const response = await fetch(url, {
            method: method,
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(appData)
        });

        if (!response.ok) {
            const errData = await response.json();
            throw new Error(errData.details || 'API Error');
        }
        return await response.json();
    } catch (error) {
        console.error("Error writing via API: ", error.message);
        return false;
    }
}

// 🌟 ดึงข้อมูลแอปของนักพัฒนามาแสดงใน Dashboard
async function loadDeveloperApps(email) {
    const container = document.getElementById('developer-apps-container');
    if (!container) return;

    container.innerHTML = '<div class="text-center py-8 text-sm text-gray-500">กำลังโหลดข้อมูล...</div>';

    try {
        const isStatic = isStaticConsoleHost();
        const [appsRes, aiStatusRes, aiOverviewRes] = await Promise.all([
            fetch(`${API_BASE_URL}/api/apps`, { cache: 'no-store' }),
            isStatic ? Promise.resolve(null) : fetch(`${API_BASE_URL}/api/ai-manager/status`).catch(() => null),
            isStatic ? Promise.resolve(null) : fetch(`${API_BASE_URL}/api/ai-agents/overview`).catch(() => null),
        ]);
        if (!appsRes || !appsRes.ok) throw new Error('Failed to load apps');
        const allApps = await appsRes.json();
        const aiStatus = aiStatusRes && aiStatusRes.ok ? await aiStatusRes.json() : null;
        const aiOverview = aiOverviewRes && aiOverviewRes.ok ? await aiOverviewRes.json() : null;

        // กรองเฉพาะแอปของนักพัฒนาคนนี้
        const myApps = allApps.filter(app => app.developerEmail === email);
        window.developerApps = myApps;

        container.innerHTML = '';

        // 🤖 แสดงสถานะผู้จัดการ AI (ช่วยตรวจสอบและอนุมัติแทนแอดมิน)
        const pendingMine = myApps.filter(a => a.status === 'pending').length;
        const totalPendingAll = aiStatus ? aiStatus.pendingCount : pendingMine;
        if (aiStatus) {
            const aiReady = Boolean(aiStatus.configured);
            const autoOn = Boolean(aiStatus.autoApproveEnabled);
            container.innerHTML += `
                <div class="col-span-1 md:col-span-2 lg:col-span-3 ${aiReady ? 'bg-indigo-50/80 border-indigo-200' : 'bg-amber-50 border-amber-200'} border rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-2">
                    <div class="flex items-start sm:items-center gap-3">
                        <div class="w-10 h-10 rounded-xl ${aiReady ? 'bg-indigo-600 text-white' : 'bg-amber-500 text-white'} flex items-center justify-center text-xl shrink-0">🤖</div>
                        <div>
                            <div class="text-sm font-bold text-gray-900">
                                ผู้จัดการระบบ AI (Shenall AI Manager)
                                <span class="ml-1 text-[10px] px-2 py-0.5 rounded-full ${aiReady ? 'bg-green-100 text-green-700' : 'bg-amber-100 text-amber-800'}">
                                    ${aiReady ? (autoOn ? 'อนุมัติอัตโนมัติเปิดอยู่' : 'พร้อมตรวจสอบ') : 'รอเลือก GEMINI_API_KEY'}
                                </span>
                            </div>
                            <p class="text-xs text-gray-600 mt-0.5">
                                ${aiReady
                                    ? `คอยตรวจสอบและอนุมัติแอปแทนแอดมินชั่วคราว${totalPendingAll > 0 ? ` • มีแอปค้างรอตรวจ ${totalPendingAll} รายการ` : ' • ไม่มีรายการค้าง'}`
                                    : 'กรุณาตั้งค่า GEMINI_API_KEY ใน Settings > Secrets เพื่อให้ AI Manager ตรวจสอบและอนุมัติแอปอัตโนมัติ'}
                            </p>
                        </div>
                    </div>
                    ${totalPendingAll > 0 ? `
                        <button onclick="runAIManagerBatch('developer')" class="px-4 py-2 bg-indigo-600 text-white text-xs font-bold rounded-xl hover:bg-indigo-700 transition-colors shadow-sm shrink-0">
                            🤖 ให้ AI ตรวจแอปที่รออนุมัติ (${totalPendingAll})
                        </button>
                    ` : ''}
                </div>
            `;
        }

        // 📊 สรุปผลจาก AI 3 ตัวสำหรับค่ายของฉัน (กฎ & โทษ / ยอด & อันดับ / บัญชีค่าย)
        if (aiOverview) {
            const devPenaltyApp = myApps.find(a => a.penaltyLevel && a.penaltyLevel !== 'none');
            const policySummaryText = devPenaltyApp
                ? `พบสถานะ ${devPenaltyApp.penaltyLevel}: ${devPenaltyApp.penaltyNote || 'กรุณาตรวจสอบคู่มือและแก้ไข'}`
                : 'สถานะปกติ ไม่พบการละเมิดกฎมาตรฐาน';

            const myRanked = (aiOverview.ranking && Array.isArray(aiOverview.ranking.rankings) ? aiOverview.ranking.rankings : [])
                .filter(r => myApps.some(a => a.id === r.appId || a.name === r.appName))
                .sort((a, b) => (a.trendingRank || 9999) - (b.trendingRank || 9999));
            const topMyRank = myRanked[0];
            const rankingSummaryText = topMyRank
                ? `อันดับสูงสุด #${topMyRank.trendingRank} (${topMyRank.appName}) • เว็บ ${Number(topMyRank.webDownloads || 0).toLocaleString()} / แอป ${Number(topMyRank.appDownloads || 0).toLocaleString()}`
                : (myApps.length > 0 ? `ยอดโหลดรวม ${myApps.reduce((s, a) => s + Number(a.downloadCount || 0), 0).toLocaleString()} ครั้ง` : 'ยังไม่มีแอปในอันดับ');

            const myStudios = (aiOverview.accounting && Array.isArray(aiOverview.accounting.studios) ? aiOverview.accounting.studios : [])
                .filter(st => st.developerEmail === email);
            const netPayoutSum = myStudios.reduce((s, x) => s + Number(x.netPayout || 0), 0);
            const heldSum = myStudios.reduce((s, x) => s + Number(x.heldAmount || 0), 0);
            const accountingSummaryText = myStudios.length > 0
                ? `รับสุทธิ ฿${netPayoutSum.toLocaleString()}${heldSum > 0 ? ` (ระงับจ่าย ฿${heldSum.toLocaleString()})` : ''}`
                : 'รอการปิดรอบบัญชีจาก AI 3';

            container.innerHTML += `
                <div class="col-span-1 md:col-span-2 lg:col-span-3 bg-white border border-gray-200 rounded-2xl p-4 shadow-sm mb-2">
                    <div class="flex items-center justify-between mb-3">
                        <span class="text-xs font-black text-gray-800 uppercase tracking-wider">สรุปผลจาก AI 3 ตัวสำหรับค่ายของฉัน</span>
                        <button onclick="showGuidePage()" class="text-[11px] font-bold text-blue-600 hover:underline">อ่านกฎมาตรฐาน &amp; บทลงโทษ</button>
                    </div>
                    <div class="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                        <div class="p-3 rounded-xl border ${devPenaltyApp ? 'bg-red-50 border-red-200' : 'bg-gray-50 border-gray-100'}">
                            <div class="font-bold text-gray-900 mb-1">⚖️ AI 1: ตรวจกฎ &amp; บทลงโทษ</div>
                            <div class="${devPenaltyApp ? 'text-red-700 font-bold' : 'text-gray-600'}">${escapeHtml(policySummaryText)}</div>
                        </div>
                        <div class="p-3 rounded-xl border bg-gray-50 border-gray-100">
                            <div class="font-bold text-gray-900 mb-1">📈 AI 2: ยอดนิยม &amp; อันดับ</div>
                            <div class="text-gray-600">${escapeHtml(rankingSummaryText)}</div>
                        </div>
                        <div class="p-3 rounded-xl border bg-emerald-50/60 border-emerald-100">
                            <div class="flex items-center justify-between gap-2 mb-1">
                                <span class="font-bold text-gray-900">💰 AI 3: บัญชีรายได้ค่าย</span>
                                <button onclick="openDevProfile()" class="text-[11px] font-bold text-emerald-700 hover:underline">💳 บัญชีรับเงิน &amp; สลิป</button>
                            </div>
                            <div class="text-emerald-800 font-bold">${escapeHtml(accountingSummaryText)}</div>
                        </div>
                    </div>
                </div>
            `;
        }

        // 🌟 ตรวจสอบว่ามีการอัปโหลดค้างไว้หรือไม่ และแสดงแบนเนอร์ให้ดาวน์โหลดต่อ
        const ongoingUploadStr = localStorage.getItem('shenall_ongoing_upload');
        if (ongoingUploadStr) {
            try {
                const ongoingData = JSON.parse(ongoingUploadStr);
                const pct = ongoingData.size ? Math.round((ongoingData.uploadedBytes / ongoingData.size) * 100) : 0;
                container.innerHTML += `
                    <div id="ongoing-upload-banner" class="col-span-1 md:col-span-2 lg:col-span-3 bg-orange-50 border-2 border-orange-300 rounded-2xl p-5 flex flex-col md:flex-row items-center justify-between shadow-sm mb-4">
                        <div class="flex items-center mb-3 md:mb-0">
                            <div class="w-12 h-12 bg-orange-100 text-orange-600 rounded-full flex items-center justify-center text-2xl mr-4 shrink-0">⚠️</div>
                            <div>
                                <h4 class="font-bold text-base text-orange-900">พบการอัปโหลดไฟล์ค้างไว้ (Ongoing Multipart Upload)</h4>
                                <p class="text-xs text-orange-700 mt-1">ไฟล์: <span class="font-mono bg-white px-1.5 py-0.5 rounded border border-orange-100">${escapeHtml(ongoingData.filename)}</span></p>
                                <p class="text-[10px] text-orange-600 mt-0.5">สถานะ: อัปโหลดไปแล้ว ${pct}%</p>
                            </div>
                        </div>
                        <div class="flex space-x-3 w-full md:w-auto">
                            <button onclick="resumeOngoingUpload()" class="flex-1 md:flex-none px-5 py-2.5 bg-orange-500 text-white font-bold text-sm rounded-xl hover:bg-orange-600 transition-colors shadow-md">🔄 อัปโหลดและสแกนต่อ</button>
                            <button onclick="cancelOngoingUpload()" class="px-4 py-2.5 bg-white text-orange-600 border border-orange-200 font-bold text-sm rounded-xl hover:bg-orange-100 transition-colors shadow-sm">ยกเลิก</button>
                        </div>
                    </div>
                `;
            } catch (e) {}
        }

        if (myApps.length === 0) {
            container.innerHTML += `
                <div class="col-span-1 md:col-span-2 lg:col-span-3 border-2 border-dashed border-gray-200 rounded-2xl p-8 text-center bg-gray-50 mt-4">
                    <div class="w-16 h-16 bg-blue-100 text-blue-500 rounded-full flex items-center justify-center mx-auto mb-3 text-3xl">📱</div>
                    <h3 class="text-sm font-bold text-gray-800 mb-1">ยังไม่มีแอปพลิเคชันใหม่</h3>
                    <p class="text-xs text-gray-500 mb-4 px-4">เริ่มต้นสร้างและเผยแพร่แอปหรือเกมของคุณสู่ผู้ใช้งานนับล้านบน Shenall Store</p>
                    <button onclick="startNewAppFlow()" class="text-xs font-bold text-white bg-blue-600 px-6 py-2.5 rounded-xl shadow-md active:bg-blue-700 transition-colors">
                        สร้างแอปแรกของคุณ
                    </button>
                </div>
            `;
            return;
        }

        myApps.forEach(app => {
            const safeId = escapeHtml(app.id);
            const isApproved = app.status === 'approved';
            const isRejected = app.status === 'rejected';
            const dotClass = isApproved ? 'bg-green-500' : (isRejected ? 'bg-red-500' : 'bg-yellow-500');
            const textClass = isApproved ? 'text-green-600' : (isRejected ? 'text-red-600' : 'text-yellow-600');
            const statusText = isApproved ? 'เผยแพร่แล้ว (Production)' : (isRejected ? 'ไม่อนุมัติ (Rejected)' : 'รอการตรวจสอบจาก AI & Admin');
            const fallbackEmoji = escapeHtml(app.icon || '📱');
            const displayIcon = app.iconUrl ? `<img src="${escapeHtml(app.iconUrl)}" class="w-full h-full object-cover" onerror="this.parentElement.textContent='${fallbackEmoji}'">` : fallbackEmoji;

            const menuHtml = `
                <div class="relative shrink-0" onclick="event.stopPropagation()">
                    <button onclick="toggleAppMenu('${safeId}')" class="p-2 text-gray-400 hover:text-gray-600 rounded-full hover:bg-gray-100 transition-colors">
                        <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 5v.01M12 12v.01M12 19v.01M12 6a1 1 0 110-2 1 1 0 010 2zm0 7a1 1 0 110-2 1 1 0 010 2zm0 7a1 1 0 110-2 1 1 0 010 2z"></path></svg>
                    </button>
                    <div id="app-menu-${safeId}" class="hidden absolute right-0 mt-2 w-56 bg-white rounded-xl shadow-lg border border-gray-100 z-50 py-2">
                        ${app.status === 'pending' ? `
                        <button onclick="reviewAppWithAIManagerUI('${safeId}', 'developer')" class="w-full text-left px-4 py-2 text-sm text-indigo-600 hover:bg-indigo-50 font-bold flex items-center">
                            <span class="mr-2">🤖</span> ส่งให้ AI Manager อนุมัติทันที
                        </button>` : ''}
                        <button onclick="editApp('${safeId}')" class="w-full text-left px-4 py-2 text-sm text-gray-700 hover:bg-gray-50 hover:text-gray-900 font-bold flex items-center">
                            <svg class="w-4 h-4 mr-2" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z"></path></svg>
                            ${isRejected ? 'แก้ไขและส่งตรวจใหม่' : 'แก้ไขข้อมูลแอป (Edit)'}
                        </button>
                        ${isApproved ? `
                        <button onclick="prepareUpdateApp('${safeId}')" class="w-full text-left px-4 py-2 text-sm text-gray-700 hover:bg-blue-50 hover:text-blue-600 font-bold flex items-center">
                            <svg class="w-4 h-4 mr-2" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15"></path></svg>
                            อัปเดตแอป (Update)
                        </button>` : ''}
                        <button onclick="removeAppFromStore('${safeId}')" class="w-full text-left px-4 py-2 text-sm text-red-600 hover:bg-red-50 font-bold flex items-center">
                            <svg class="w-4 h-4 mr-2" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"></path></svg>
                            ถอดการติดตั้งออก (ลบ)
                        </button>
                    </div>
                </div>
            `;

            const aiBadgeHtml = app.aiReview && app.aiReview.summary
                ? `<p class="text-[10px] text-indigo-600 mt-1 line-clamp-1">🤖 ${escapeHtml(app.aiReview.summary)}</p>`
                : '';

            const rejectionHtml = isRejected && app.rejectionReason
                ? `<p class="text-[10px] text-red-500 mt-1 line-clamp-2">เหตุผล: ${escapeHtml(app.rejectionReason)}</p>`
                : '';

            container.innerHTML += `
                <div class="bg-white rounded-2xl shadow-sm border border-gray-100 p-4 flex items-center justify-between hover:shadow-md transition-shadow">
                    <div class="flex items-center min-w-0">
                        <div class="w-12 h-12 ${escapeHtml(app.bgClass || 'bg-gray-200')} rounded-xl flex items-center justify-center overflow-hidden text-2xl mr-3 shadow-sm border border-gray-100 text-white shrink-0">${displayIcon}</div>
                        <div class="min-w-0">
                            <h4 class="font-bold text-sm text-gray-900 truncate">${escapeHtml(app.name)}</h4>
                            <p class="text-[10px] text-gray-500 truncate">${escapeHtml(app.category)}${app.subCategory ? ' • ' + escapeHtml(app.subCategory) : ''} | v${escapeHtml(app.version || '1.0.0')} | โหลด: ${app.downloadCount || 0}</p>
                            <div class="flex items-center mt-1">
                                <div class="w-2 h-2 rounded-full ${dotClass} mr-1 shrink-0"></div>
                                <span class="text-[10px] font-bold ${textClass}">${statusText}</span>
                            </div>
                            ${aiBadgeHtml}
                            ${rejectionHtml}
                        </div>
                    </div>
                    ${menuHtml}
                </div>
            `;
        });
    } catch (error) {
        console.error('Error loading developer apps:', error);
        container.innerHTML = `<div class="col-span-full text-center py-10 bg-white rounded-2xl border border-gray-200"><p class="text-sm font-bold text-gray-800 mb-1">ไม่สามารถเชื่อมต่อข้อมูลได้</p><p class="text-xs text-gray-500 mb-4">กรุณาตรวจสอบอินเทอร์เน็ตแล้วลองใหม่อีกครั้ง</p><button onclick="loadDeveloperApps('${escapeHtml(email)}')" class="px-5 py-2 bg-slate-900 text-white text-xs font-bold rounded-full cursor-pointer">ลองใหม่อีกครั้ง</button></div>`;
    }
}

// 🌟 ระบบกลับไปอัปโหลดไฟล์เดิมต่อให้เสร็จ
window.resumeOngoingUpload = function() {
    document.querySelectorAll('[id^="console-state-"]').forEach(el => el.classList.add('hidden'));

    const appName = document.getElementById('devAppName').value.trim() || 'ดำเนินการอัปโหลดต่อ';
    if (document.getElementById('displayDevAppName')) document.getElementById('displayDevAppName').innerText = appName;

    document.getElementById('console-state-step4').classList.remove('hidden');
    window.scrollTo({ top: 0, behavior: 'smooth' });

    showToast('กรุณาเลือกไฟล์เดิมเพื่อดำเนินการอัปโหลดและสแกนต่อ');

    window.isResumingUpload = true;
    const apkInput = document.getElementById('devApkInput');
    if (apkInput) apkInput.click();
};

window.cancelOngoingUpload = async function() {
    const ok = await showConfirmModal({
        title: 'ยกเลิกการอัปโหลดที่ค้างอยู่',
        message: 'คุณต้องการยกเลิกการอัปโหลดไฟล์ที่ค้างอยู่นี้ใช่หรือไม่? (ข้อมูลที่อัปโหลดไปแล้วจะถูกทิ้ง)',
        confirmText: 'ยกเลิกการอัปโหลด',
        cancelText: 'ทำต่อ',
        danger: true
    });
    if (ok) {
        localStorage.removeItem('shenall_ongoing_upload');
        showToast('ยกเลิกการอัปโหลดเรียบร้อยแล้ว');

        const banner = document.getElementById('ongoing-upload-banner');
        if (banner) banner.remove();
    }
};

// 🌟 ระบบเปิด/ปิดเมนู
window.toggleAppMenu = function(appId) {
    document.querySelectorAll('[id^="app-menu-"]').forEach(menu => {
        if (menu.id !== `app-menu-${appId}`) menu.classList.add('hidden');
    });
    const menu = document.getElementById(`app-menu-${appId}`);
    if (menu) menu.classList.toggle('hidden');
};

// ปิดเมนูเมื่อคลิกที่อื่น
document.addEventListener('click', () => {
    document.querySelectorAll('[id^="app-menu-"]').forEach(menu => menu.classList.add('hidden'));
});

window.deleteExistingScreenshot = async function(button, url) {
    const ok = await showConfirmModal({
        title: 'ลบรูปภาพหน้าจอ',
        message: 'คุณต้องการลบรูปภาพนี้ใช่หรือไม่?',
        confirmText: 'ลบรูปภาพ',
        cancelText: 'ยกเลิก',
        danger: true
    });
    if (ok) {
        button.parentElement.remove();
        window.screenshotsToKeep = (window.screenshotsToKeep || []).filter(item => item !== url);
        showToast('ลบรูปภาพแล้ว');
    }
};

function showRetryButtons(modal, content, retryCallback) {
    const existingContainer = document.getElementById('retryActionBtnContainer');
    if (existingContainer) existingContainer.remove();

    const container = document.createElement('div');
    container.id = 'retryActionBtnContainer';
    container.className = 'mt-6 flex space-x-4';
    container.innerHTML = `
        <button id="retryActionBtn" class="flex-1 bg-blue-600 text-white font-bold py-3 rounded-xl active:bg-blue-700 transition-colors text-sm shadow-md">ลองอีกครั้ง</button>
        <button id="cancelActionBtn" class="flex-1 bg-gray-600 text-white font-bold py-3 rounded-xl active:bg-gray-700 transition-colors text-sm">ยกเลิก</button>
    `;
    content.appendChild(container);

    document.getElementById('retryActionBtn').onclick = () => {
        container.remove();
        retryCallback();
    };

    document.getElementById('cancelActionBtn').onclick = () => {
        modal.classList.add('opacity-0');
        content.classList.add('scale-95');
        setTimeout(() => {
            modal.classList.add('hidden');
            modal.classList.remove('flex');
        }, 300);
    };
}

// 🌟 ระบบอัปเดตแอป (ตรวจจับความแตกต่างของไฟล์)
let updatingAppId = null;
window.prepareUpdateApp = function(appId, explicitName) {
    updatingAppId = appId;
    const appObj = window.developerApps ? window.developerApps.find(a => a.id === appId) : null;
    const appName = explicitName || (appObj ? appObj.name : 'แอปพลิเคชัน');

    let input = document.getElementById('updateApkInput');
    if (!input) {
        input = document.createElement('input');
        input.type = 'file';
        input.id = 'updateApkInput';
        input.accept = '.apk,.aab';
        input.style.display = 'none';
        document.body.appendChild(input);
    }

    input.value = '';
    input.onchange = function(e) {
        if (e.target.files && e.target.files.length > 0) {
            startUpdateScan(e.target.files[0], appName);
        }
    };
    input.click();
};

async function startUpdateScan(file, appName) {
    const modal = document.getElementById('aiScanModal');
    const content = document.getElementById('aiScanModalContent');
    const progressBar = document.getElementById('aiScanProgress');
    const percentText = document.getElementById('aiScanPercentage');
    const statusText = document.getElementById('aiScanStatus');
    const logsBox = document.getElementById('aiScanLogs');
    
    // ลบปุ่ม retry เก่าถ้ามี
    const oldRetryBtn = document.getElementById('retryActionBtnContainer');
    if (oldRetryBtn) oldRetryBtn.remove();

    progressBar.style.width = '0%';
    percentText.innerText = '0%';
    statusText.innerText = `กำลังเตรียมอัปเดตแพตช์สำหรับ ${appName}...`;
    statusText.className = 'text-sm text-purple-300 mb-6 ai-scanning';
    logsBox.innerHTML = `<div class="text-gray-400">[System] เตรียมช่องทางการอัปโหลดไฟล์อัปเดต...</div>`;

    modal.classList.remove('hidden');
    modal.classList.add('flex');
    setTimeout(() => { modal.classList.remove('opacity-0'); content.classList.remove('scale-95'); }, 10);

    window.currentUploadContext = `update|${updatingAppId}|${appName}`; // 🌟 บันทึกบริบทว่าเป็นการอัปเดต

    try {
        // 🌟 ขั้นตอนที่ 1: อัปโหลดขึ้นระบบจัดเก็บที่ปลอดภัย
        const apkUrl = await uploadToR2(file, (progress) => {
            let percent = Math.round(progress * 40); 
            progressBar.style.width = percent + '%';
            percentText.innerText = percent + '%';
            statusText.innerText = `กำลังอัปโหลดไฟล์อัปเดตอย่างปลอดภัย: ${Math.round(progress * 100)}%`;
        }, 3, logsBox);
        
        if (!apkUrl) throw new Error("อัปโหลดไฟล์อัปเดตไม่สำเร็จ");
                
        logsBox.insertAdjacentHTML('beforeend', `<div class="text-green-400">[Upload] อัปโหลดไฟล์อัปเดตเสร็จสมบูรณ์ 100%</div>`);
        logsBox.insertAdjacentHTML('beforeend', `<div class="text-blue-300">[System] แจ้ง AI ตรวจสอบและเปรียบเทียบไฟล์...</div>`);
        logsBox.scrollTop = logsBox.scrollHeight;
        
        progressBar.style.width = '45%';
        percentText.innerText = '45%';
        statusText.innerText = 'กำลังสร้างไฟล์ Delta Patch...';

            // 🌟 ขั้นตอนที่ 2: สั่ง Server สแกนและอัปเดตจาก URL
            fetch(`${API_BASE_URL}/api/scan-apk`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    apkUrl: apkUrl,
                    originalname: file.name,
                    size: file.size,
                    declaredIap: 0 
                })
            })
            .then(res => res.json().then(data => ({ status: res.status, body: data })))
            .then(async ({ status, body }) => {
                if (status === 200) {
                    logsBox.insertAdjacentHTML('beforeend', `<div id="updateScanTimeLog" class="text-cyan-300 mb-1">[Status] กำลังเริ่มตรวจหาไวรัสและเปรียบเทียบไฟล์...</div>`);
                    let logIndex = 0;
                    let scanStartTime = Date.now();
                    const result = body;
                    
                    const logInterval = setInterval(async () => {
                        if (logIndex < result.logs.length) {
                            const logMsg = result.logs[logIndex];
                            let logColor = "text-green-400";
                            if (logMsg.includes("[Warning]") || logMsg.includes("⚠️") || logMsg.includes("🚨") || logMsg.includes("ไม่แน่ใจ")) logColor = "text-red-400 font-bold";
                            if (logMsg.includes("[Error]") || logMsg.includes("[Penalty]")) logColor = "text-red-500 font-black";
                            if (logMsg.includes("[System]") || logMsg.includes("[Info]")) logColor = "text-blue-300";
                            if (logMsg.includes("[Download]")) logColor = "text-purple-300";
                            
                            logsBox.insertAdjacentHTML('beforeend', `<div class="${logColor} mb-1">${logMsg}</div>`);
                            logsBox.scrollTop = logsBox.scrollHeight;
                            
                            let simulatedPercent = 45 + Math.round(((logIndex + 1) / result.logs.length) * 45);
                            progressBar.style.width = simulatedPercent + '%';
                            percentText.innerText = simulatedPercent + '%';
                            
                            // 🌟 Update Scan ETA
                            let elapsedScanTime = (Date.now() - scanStartTime) / 1000;
                            let scanProgress = (logIndex + 1) / result.logs.length;
                            let remainingScanTime = Math.max(0, (elapsedScanTime / scanProgress) - elapsedScanTime);
                            let updateScanTimeLog = document.getElementById('updateScanTimeLog');
                            if (updateScanTimeLog) updateScanTimeLog.innerText = `[Status] ตรวจหาไวรัสและเปรียบเทียบไฟล์: ${Math.round(scanProgress * 100)}% | เวลาเหลือประมาณ: ${Math.ceil(remainingScanTime)} วิ`;

                            logIndex++;
                        } else {
                            clearInterval(logInterval);
                            let updateScanTimeLog = document.getElementById('updateScanTimeLog');
                            if (updateScanTimeLog) updateScanTimeLog.innerText = `[Status] ตรวจสอบและเปรียบเทียบเสร็จสมบูรณ์ 100%`;
                            
                            progressBar.style.width = '90%';
                            percentText.innerText = '90%';
                            logsBox.insertAdjacentHTML('beforeend', `<div class="text-blue-300">[Patch] สร้างไฟล์อัปเดต (Delta Patch) สำเร็จ</div>`);
                            logsBox.insertAdjacentHTML('beforeend', `<div class="text-green-400 font-bold">[Success] เตรียมบันทึกข้อมูลอัปเดตลงสโตร์</div>`);
                            logsBox.scrollTop = logsBox.scrollHeight;
                            statusText.innerText = 'กำลังบันทึกการอัปเดตลงสโตร์...';

                            try {
                                const oldApp = window.developerApps.find(a => a.id === updatingAppId);
                                const oldVersion = oldApp && oldApp.version ? String(oldApp.version).trim() : '1.0.0';
                                const scannedVersion = result.appInfo && result.appInfo.versionName ? String(result.appInfo.versionName).trim() : '';
                                let newVersion = '';
                                if (scannedVersion && scannedVersion !== oldVersion) {
                                    newVersion = scannedVersion;
                                } else {
                                    const parts = oldVersion.split('.');
                                    const lastIdx = parts.length - 1;
                                    const lastNum = parseInt(parts[lastIdx], 10);
                                    if (!Number.isNaN(lastNum)) {
                                        parts[lastIdx] = String(lastNum + 1);
                                        newVersion = parts.join('.');
                                    } else {
                                        newVersion = oldVersion + '.1';
                                    }
                                }
                                const updateRes = await fetch(`${API_BASE_URL}/api/apps/${updatingAppId}`, {
                                    method: 'PUT',
                                    headers: { 'Content-Type': 'application/json' },
                                    body: JSON.stringify({
                                        apkUrl: body.apkUrl,
                                        size: (body.apkSize / (1024 * 1024)).toFixed(1) + " MB",
                                        version: newVersion,
                                        patch: null,
                                        timestamp: new Date().toISOString()
                                    })
                                });

                                if (!updateRes.ok) throw new Error('Update failed');

                                progressBar.style.width = '100%';
                                percentText.innerText = '100%';
                                statusText.className = 'text-base text-green-400 font-bold mb-8';
                                statusText.innerText = 'อัปเดตแอปพลิเคชันเสร็จสมบูรณ์!';
                                
                                setTimeout(() => {
                                    modal.classList.add('opacity-0');
                                    content.classList.add('scale-95');
                                    setTimeout(() => {
                                        modal.classList.add('hidden');
                                        modal.classList.remove('flex');
                                        const userStr = localStorage.getItem('shenall_user');
                                        if (userStr) loadDeveloperApps(JSON.parse(userStr).email);
                                        showToast(`อัปเดตแอป ${appName} เป็นเวอร์ชันใหม่แล้ว! ผู้ใช้จะเห็นการอัปเดตเร็วๆ นี้`);
                                    }, 300);
                                }, 1500);
                                
                            } catch (err) {
                                statusText.innerText = '❌ เกิดข้อผิดพลาดตอนบันทึกข้อมูล';
                                statusText.className = 'text-base text-red-400 font-bold mb-8';
                                logsBox.insertAdjacentHTML('beforeend', `<div class="text-red-400">[Error] บันทึกข้อมูลอัปเดตล้มเหลว</div>`);
                                logsBox.scrollTop = logsBox.scrollHeight;
                            }
                        }
                    }, 350);
                } else {
                    statusText.innerText = '❌ อัปเดตไม่สำเร็จ';
                    statusText.className = 'text-base text-red-400 font-bold mb-8';
                    logsBox.innerHTML += `<div class="text-red-400">[Error] ${body.error}</div>`;
                    logsBox.scrollTop = logsBox.scrollHeight;
                }
            }).catch(err => {
                statusText.innerText = '❌ การเชื่อมต่อล้มเหลว';
                statusText.className = 'text-base text-red-400 font-bold mb-8';
                logsBox.innerHTML += `<div class="text-red-400">[Error] การเชื่อมต่อกับเซิร์ฟเวอร์ขัดข้อง</div>`;
                logsBox.scrollTop = logsBox.scrollHeight;
            });
    } catch (e) {
        statusText.innerText = '❌ ไม่สามารถอัปโหลดไฟล์ได้';
        statusText.className = 'text-base text-red-400 font-bold mb-8';
        logsBox.innerHTML += `<div class="text-red-400">[Error] ${e.message}</div>`;
        logsBox.scrollTop = logsBox.scrollHeight;
    }
}

// 🌟 ระบบถอดการติดตั้งแอปออกจาก Store (ลบข้อมูล)
window.removeAppFromStore = async function(appId, explicitName) {
    document.querySelectorAll('[id^="app-menu-"]').forEach(menu => menu.classList.add('hidden'));
    const appObj = window.developerApps ? window.developerApps.find(a => a.id === appId) : null;
    const appName = explicitName || (appObj ? appObj.name : 'แอปพลิเคชัน');
    const ok = await showConfirmModal({
        title: 'ถอดการติดตั้งแอปออกจากสโตร์',
        message: `คุณแน่ใจหรือไม่ว่าต้องการถอดการติดตั้ง "${appName}" ออกจากสโตร์?\nการกระทำนี้จะลบแอปและผู้ใช้ใหม่จะไม่สามารถดาวน์โหลดได้อีก`,
        confirmText: 'ถอดการติดตั้ง (ลบ)',
        cancelText: 'ยกเลิก',
        danger: true
    });
    if (!ok) return;

    showToast(`กำลังลบแอป ${appName}...`);
    try {
        const response = await fetch(`${API_BASE_URL}/api/apps/${encodeURIComponent(appId)}`, {
            method: 'DELETE'
        });

        if (!response.ok) throw new Error('Delete failed');

        showToast(`ถอดการติดตั้ง ${appName} ออกจากสโตร์เรียบร้อยแล้ว`);
        const userStr = localStorage.getItem('shenall_user');
        if (userStr) loadDeveloperApps(JSON.parse(userStr).email);
    } catch (error) {
        console.error('Delete App Error:', error);
        showToast('❌ เกิดข้อผิดพลาดในการลบแอป');
    }
};

// 🌟 ระบบจำลองการแสดงผลเมื่อเลือกไฟล์ (ทำงานฝั่งหน้าบ้าน)
window.handleAppIconUpload = function(input) {
    if (input.files && input.files[0]) {
        const reader = new FileReader();
        reader.onload = function(e) {
            const preview = document.getElementById('appIconPreview');
            preview.innerHTML = `<img src="${e.target.result}" class="w-full h-full object-cover">`;
            preview.classList.remove('border-dashed', 'text-gray-400', 'bg-gray-50');
            preview.classList.add('border-blue-400', 'bg-white');
        }
        reader.readAsDataURL(input.files[0]);
        showToast('เลือกไอคอนแอปพลิเคชันสำเร็จ');
    }
};

window.handleLogoUpload = function(input) {
    if (input.files && input.files[0]) {
        const reader = new FileReader();
        reader.onload = function(e) {
            const preview = document.getElementById('devLogoPreview');
            preview.innerHTML = `<img src="${e.target.result}" class="w-full h-full object-cover">`;
            preview.classList.remove('border-dashed', 'text-gray-400', 'bg-gray-50');
            preview.classList.add('border-blue-400', 'bg-white');
            window.devLogoBase64 = e.target.result;
        }
        reader.readAsDataURL(input.files[0]);
        showToast('เลือกรูปภาพโลโก้สำเร็จ');
    }
};

window.handleApkUpload = function(input) {
    if (input.files && input.files[0]) {
        const file = input.files[0];
        document.getElementById('devApkIcon').innerText = '✅';
        document.getElementById('devApkText').innerText = file.name;
        document.getElementById('devApkSubText').innerText = (file.size / (1024 * 1024)).toFixed(2) + ' MB';
        document.getElementById('devApkPreviewBox').classList.add('border-blue-400', 'bg-blue-50');
        document.getElementById('devApkPreviewBox').classList.remove('border-gray-300', 'border-dashed');
        showToast('เลือกไฟล์ติดตั้งสำเร็จ');

        // 🌟 ถ้าระบบกำลัง Resume ให้ออโต้กดปุ่ม Submit เพื่อเปิดกล่องดำให้ทันที
        if (window.isResumingUpload) {
            window.isResumingUpload = false;
            startShenallAIScan();
        }
    }
};

window.handleScreenshotUpload = function(input) {
    if (input.files && input.files.length > 0) {
        document.getElementById('devScreenshotText').innerText = `เลือกแล้ว ${input.files.length} ภาพ`;
        document.getElementById('devScreenshotBox').classList.add('border-blue-400', 'bg-blue-50');
        document.getElementById('devScreenshotBox').classList.remove('border-gray-300', 'border-dashed');
        showToast(`เลือกสกรีนช็อต ${input.files.length} ภาพสำเร็จ`);
    }
};

window.handleVideoUpload = function(input) {
    if (input.files && input.files[0]) {
        document.getElementById('devVideoText').innerText = 'เลือกวิดีโอแล้ว';
        document.getElementById('devVideoBox').classList.add('border-blue-400', 'bg-blue-50');
        document.getElementById('devVideoBox').classList.remove('border-gray-300', 'border-dashed');
        showToast('เลือกวิดีโอตัวอย่างสำเร็จ');
    }
};

// 🌟 ระบบจัดการฟอร์มราคาแอป
window.togglePriceOptions = function() {
    const isFree = document.getElementById('priceFree').checked;
    const freeOptions = document.getElementById('free-options-container');
    const paidOptions = document.getElementById('paid-options-container');

    if (isFree) {
        if (freeOptions) freeOptions.classList.remove('hidden');
        if (paidOptions) paidOptions.classList.add('hidden');
    } else {
        if (freeOptions) freeOptions.classList.add('hidden');
        if (paidOptions) paidOptions.classList.remove('hidden');
        window.calculateRevenue();
    }
};

window.calculateRevenue = function() {
    const priceInput = document.getElementById('devAppPriceValue');
    const revenueDisplay = document.getElementById('calculatedRevenue');
    const routingHint = document.getElementById('devAppPriceRoutingHint');

    if (!priceInput || !revenueDisplay) return;

    let price = parseFloat(priceInput.value);
    if (isNaN(price) || price <= 0) {
        revenueDisplay.innerText = "0.00";
        if (routingHint) {
            routingHint.className = 'text-[11px] text-gray-500 mb-3';
            routingHint.innerHTML = '• ราคาต่ำกว่า ฿10 (เช่น โปรโมชั่น): โอนเข้า PromptPay บัญชี นายวรากร ไฮ้สุวรรณ์ โดยตรง (แนบสลิป)<br>• ราคา ฿10 ขึ้นไป: ชำระผ่าน Stripe PromptPay อัตโนมัติ (ผู้รับ: STRIPE PAYMENTS (THAILAND) LTD)';
        }
        return;
    }

    if (routingHint) {
        if (price < 10) {
            routingHint.className = 'text-[11px] font-semibold text-sky-700 bg-sky-50 border border-sky-200 rounded-lg px-2.5 py-1.5 mb-3';
            routingHint.innerText = `ช่องทางที่จะใช้สำหรับราคา ฿${price.toFixed(2)}: โอนเข้า PromptPay บัญชี นายวรากร ไฮ้สุวรรณ์ โดยตรง + แนบสลิป (เพราะต่ำกว่า ฿10)`;
        } else {
            routingHint.className = 'text-[11px] font-semibold text-indigo-700 bg-indigo-50 border border-indigo-200 rounded-lg px-2.5 py-1.5 mb-3';
            routingHint.innerText = `ช่องทางที่จะใช้สำหรับราคา ฿${price.toFixed(2)}: Stripe PromptPay QR ปลดล็อกอัตโนมัติ (ชื่อผู้รับในแอปธนาคาร: STRIPE PAYMENTS (THAILAND) LTD)`;
        }
    }

    let revenue = price * 0.85;
    revenueDisplay.innerText = revenue.toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
};

// 🌟 ========================================== 🌟
// 🌟 ระบบ ADMIN DASHBOARD (สำหรับผู้ดูแลระบบ) 🌟
// 🌟 ========================================== 🌟
window.currentAdminFilter = 'pending';
window.currentAISuiteTab = 'policy';

window.setAdminFilter = function(filter) {
    window.currentAdminFilter = filter;
    renderAdminDashboardList();
};

window.setAISuiteTab = function(tab) {
    window.currentAISuiteTab = tab;
    renderThreeAIAgentsPanel(window.latestAISuiteOverview, window.latestAdminReports || []);
};

window.showAdminDashboard = function() {
    const userStr = localStorage.getItem('shenall_user');
    const userData = userStr ? JSON.parse(userStr) : null;
    if (!isAdminUser(userData)) {
        showToast('⛔ ไม่มีสิทธิ์เข้าถึงโหมดผู้ดูแลระบบ');
        return;
    }
    document.querySelectorAll('[id^="console-state-"]').forEach(el => el.classList.add('hidden'));

    let adminState = document.getElementById('console-state-admin');
    if (!adminState) {
        adminState = document.createElement('div');
        adminState.id = 'console-state-admin';
        adminState.className = 'block';
        adminState.innerHTML = `
            <div class="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-4 mb-6">
                <h2 class="text-2xl font-bold text-gray-800">👑 โหมดแอดมิน &amp; ศูนย์บัญชาการ AI</h2>
                <button onclick="checkLoginState()" class="text-sm font-bold text-gray-600 bg-gray-100 px-5 py-2.5 rounded-full hover:bg-gray-200 transition-colors self-start sm:self-auto">
                    กลับโหมดนักพัฒนา
                </button>
            </div>
            <div id="admin-promptpay-panel" class="mb-6"></div>
            <div id="admin-ai-manager-panel" class="mb-6"></div>
            <div id="admin-ai-suite-panel" class="mb-6"></div>
            <div id="admin-filter-tabs" class="flex flex-wrap gap-2 mb-5"></div>
            <div id="admin-apps-container" class="grid grid-cols-1 gap-4"></div>
        `;
        document.querySelector('main').appendChild(adminState);
    } else {
        adminState.classList.remove('hidden');
    }

    window.scrollTo({ top: 0, behavior: 'smooth' });
    loadAdminDashboard();
};

function renderAdminPromptPayPanel(payCfg, adminPurchases) {
    const panel = document.getElementById('admin-promptpay-panel');
    if (!panel) return;

    const isStatic = isStaticConsoleHost();
    const configured = Boolean(payCfg && payCfg.promptPayConfigured);
    const autoVerify = Boolean(payCfg && payCfg.autoSlipVerify);
    const ppId = (payCfg && payCfg.promptPayId) || '';
    const ppName = (payCfg && payCfg.promptPayName) || 'Shenall Store';

    const orders = Array.isArray(adminPurchases) ? adminPurchases : [];
    const pendingOrders = orders.filter(o => o.status === 'pending_verification');
    const recentOrders = orders.slice(0, 12);

    const statusBadge = (status) => {
        if (status === 'paid') return '<span class="text-[10px] bg-emerald-100 text-emerald-700 font-bold px-2 py-0.5 rounded-full">ชำระแล้ว</span>';
        if (status === 'rejected') return '<span class="text-[10px] bg-red-100 text-red-700 font-bold px-2 py-0.5 rounded-full">ปฏิเสธสลิป</span>';
        return '<span class="text-[10px] bg-amber-100 text-amber-800 font-bold px-2 py-0.5 rounded-full">รอตรวจสลิป</span>';
    };

    const ordersHtml = recentOrders.length === 0
        ? '<div class="text-xs text-gray-500 bg-white/70 border border-emerald-100 rounded-xl p-4 text-center">ยังไม่มีรายการชำระเงิน PromptPay จากผู้ซื้อ</div>'
        : `<div class="space-y-2.5 max-h-80 overflow-y-auto pr-1">
            ${recentOrders.map(o => {
                const oid = escapeHtml(o.id);
                const dateStr = o.purchasedAt ? new Date(o.purchasedAt).toLocaleString('th-TH', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '';
                const isPending = o.status === 'pending_verification';
                const slipBtn = o.slipUrl
                    ? `<button type="button" onclick="openPayoutSlipModal('${escapeHtml(o.slipUrl)}')" class="px-3 py-1.5 bg-blue-50 text-blue-700 border border-blue-200 rounded-lg text-[11px] font-bold hover:bg-blue-100 shrink-0">🧾 ดูสลิป</button>`
                    : '';
                const actionBtns = isPending
                    ? `<button type="button" onclick="reviewSlipOrder('${oid}', 'approve')" class="px-3 py-1.5 bg-emerald-600 text-white rounded-lg text-[11px] font-bold hover:bg-emerald-700 shrink-0">✅ อนุมัติปลดล็อกแอป</button>
                       <button type="button" onclick="reviewSlipOrder('${oid}', 'reject')" class="px-3 py-1.5 bg-red-50 text-red-600 border border-red-200 rounded-lg text-[11px] font-bold hover:bg-red-100 shrink-0">❌ ปฏิเสธสลิป</button>`
                    : '';
                return `
                    <div class="bg-white rounded-xl border ${isPending ? 'border-amber-300 shadow-xs' : 'border-gray-200'} p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div class="min-w-0">
                            <div class="flex flex-wrap items-center gap-1.5">
                                <span class="font-bold text-sm text-gray-900">${escapeHtml(o.appName || 'App')}</span>
                                <span class="text-xs font-extrabold text-emerald-700 tabular-nums">฿${Number(o.amount || 0).toFixed(2)}</span>
                                ${statusBadge(o.status)}
                            </div>
                            <div class="text-xs text-gray-600 mt-1 truncate">ผู้ซื้อ: <strong>${escapeHtml(o.buyerName || '-')}</strong> (${escapeHtml(o.buyerEmail || '-')})</div>
                            <div class="text-[11px] text-gray-400 mt-0.5">${escapeHtml(dateStr)}${o.verifiedBy ? ` · ตรวจโดย: ${escapeHtml(o.verifiedBy)}` : ''}${o.rejectionReason ? ` · เหตุผล: ${escapeHtml(o.rejectionReason)}` : ''}</div>
                        </div>
                        <div class="flex flex-wrap items-center gap-2 shrink-0">
                            ${slipBtn}
                            ${actionBtns}
                        </div>
                    </div>
                `;
            }).join('')}
        </div>`;

    const stripeReady = Boolean(payCfg && payCfg.stripeConfigured);
    const stripeMode = (payCfg && payCfg.stripeMode) || '';
    const stripeWebhookOk = Boolean(payCfg && payCfg.stripeWebhookConfigured);
    const stripeProjectId = (payCfg && payCfg.stripeProjectId) || 'shenall-store';
    const webhookUrl = `${window.location.origin}/api/webhooks/stripe`;

    const stripeCardHtml = `
        <div class="rounded-2xl border ${stripeReady ? 'bg-indigo-50/75 border-indigo-200' : 'bg-slate-50 border-slate-200'} p-5 shadow-sm mb-4">
            <div class="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                <div class="flex items-start gap-3">
                    <div class="w-11 h-11 rounded-2xl ${stripeReady ? 'bg-indigo-600' : 'bg-slate-400'} text-white flex items-center justify-center text-xl shrink-0">⚡</div>
                    <div class="min-w-0">
                        <h3 class="text-sm font-bold text-gray-900 flex flex-wrap items-center gap-2">
                            <span>ระบบชำระเงินอัตโนมัติ Stripe (PromptPay QR + โอนจ่ายค่าย)</span>
                            <span class="text-[10px] px-2.5 py-0.5 rounded-full font-bold ${stripeReady ? 'bg-indigo-100 text-indigo-800' : 'bg-amber-100 text-amber-800'}">
                                ${stripeReady ? (stripeMode === 'live' ? 'ใช้งานจริง (LIVE)' : 'โหมดทดสอบ (TEST)') : 'รอใส่ STRIPE_SECRET_KEY บน Render'}
                            </span>
                            <span class="text-[10px] px-2.5 py-0.5 rounded-full font-bold ${stripeWebhookOk ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-200 text-slate-700'}">
                                ${stripeWebhookOk ? 'Webhook พร้อม' : 'ยังไม่ได้ใส่ Webhook Secret'}
                            </span>
                        </h3>
                        <p class="text-xs text-gray-600 mt-1">
                            ใช้สำหรับยอด <strong>฿10.00 ขึ้นไป</strong> (ปลดล็อกอัตโนมัติไม่ต้องแนบสลิป) · ชื่อผู้รับในแอปธนาคาร: <strong>${escapeHtml((payCfg && payCfg.stripeRecipientName) || 'STRIPE PAYMENTS (THAILAND) LTD')}</strong> · แท็กโปรเจกต์ <strong class="font-mono">${escapeHtml(stripeProjectId)}</strong>
                        </p>
                        <div class="text-[11px] text-gray-500 mt-1.5 flex flex-wrap items-center gap-2">
                            <span>Webhook URL: <code class="bg-white border border-gray-200 px-1.5 py-0.5 rounded font-mono text-gray-800">${escapeHtml(webhookUrl)}</code></span>
                            <button type="button" data-copy-url="${escapeHtml(webhookUrl)}" onclick="copyTextWithToast(this.getAttribute('data-copy-url'), 'คัดลอก Webhook URL แล้ว')" class="text-indigo-700 font-bold hover:underline cursor-pointer">คัดลอก</button>
                            <span class="text-gray-400">· Event: <code>payment_intent.succeeded</code></span>
                        </div>
                    </div>
                </div>
            </div>
        </div>
    `;

    panel.innerHTML = `${stripeCardHtml}
        <div class="rounded-2xl border ${configured ? 'bg-emerald-50/60 border-emerald-200' : 'bg-amber-50 border-amber-200'} p-5 shadow-sm">
            <div class="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b ${configured ? 'border-emerald-200/70' : 'border-amber-200/70'}">
                <div class="flex items-start gap-3">
                    <div class="w-12 h-12 rounded-2xl ${configured ? 'bg-emerald-600' : 'bg-amber-500'} text-white flex items-center justify-center text-2xl shrink-0">💳</div>
                    <div>
                        <h3 class="text-base font-bold text-gray-900 flex flex-wrap items-center gap-2">
                            <span>ระบบรับชำระเงิน PromptPay QR + แนบสลิป ${stripeReady ? '(ยอดต่ำกว่า ฿10 · บัญชี นายวรากร ไฮ้สุวรรณ์)' : '(หลัก)'}</span>
                            <span class="text-[10px] px-2.5 py-0.5 rounded-full font-bold ${configured ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-200 text-amber-900'}">
                                ${configured ? (stripeReady ? 'เปิดรับอัตโนมัติเฉพาะราคาต่ำกว่า ฿10' : 'พร้อมรับเงินเข้าบัญชีร้านค้า') : 'กรุณากรอกเบอร์/เลข PromptPay ด้านขวา'}
                            </span>
                            <span class="text-[10px] px-2.5 py-0.5 rounded-full font-bold ${autoVerify ? 'bg-blue-100 text-blue-700' : 'bg-slate-200 text-slate-700'}">
                                ${autoVerify ? '⚡ ตรวจสลิปอัตโนมัติ (API)' : '👤 แอดมินกดอนุมัติ 1 คลิก'}
                            </span>
                        </h3>
                        <p class="text-xs text-gray-600 mt-1">
                            ไม่ต้องจดบริษัทหรือเชื่อมบัตรเครดิต — ลูกค้าสแกน QR จ่ายตามยอดจริงเข้า PromptPay แล้วแนบสลิปเพื่อปลดล็อกแอปได้ทันที
                        </p>
                    </div>
                </div>
                <div class="flex flex-wrap items-center gap-2 shrink-0">
                    <input type="text" id="adminPromptPayId" value="${escapeHtml(ppId)}" ${isStatic ? 'disabled' : ''} placeholder="เบอร์มือถือ 10 หลัก หรือ บัตร ปชช. 13 หลัก" class="w-56 bg-white border border-gray-300 rounded-xl px-3 py-2 text-xs font-mono text-gray-900 focus:border-emerald-500 outline-none">
                    <input type="text" id="adminPromptPayName" value="${escapeHtml(ppName)}" ${isStatic ? 'disabled' : ''} placeholder="ชื่อบัญชีรับเงิน" class="w-40 bg-white border border-gray-300 rounded-xl px-3 py-2 text-xs text-gray-900 focus:border-emerald-500 outline-none">
                    <button type="button" onclick="saveAdminPromptPaySettings()" ${isStatic ? 'disabled' : ''} class="px-4 py-2 ${isStatic ? 'bg-slate-400 cursor-not-allowed' : 'bg-emerald-600 hover:bg-emerald-700'} text-white text-xs font-bold rounded-xl shadow-xs transition-colors">
                        บันทึก PromptPay
                    </button>
                </div>
            </div>
            <div class="mt-4">
                <div class="flex items-center justify-between mb-2.5">
                    <div class="text-xs font-bold text-gray-800 flex items-center gap-2">
                        <span>คิวตรวจสอบสลิปลูกค้า</span>
                        ${pendingOrders.length > 0 ? `<span class="px-2 py-0.5 rounded-full bg-amber-500 text-white text-[10px] font-black">รอตรวจ ${pendingOrders.length}</span>` : ''}
                    </div>
                    <button type="button" onclick="loadAdminDashboard()" class="text-[11px] font-bold text-emerald-700 hover:underline">🔄 รีเฟรชรายการ</button>
                </div>
                ${ordersHtml}
            </div>
        </div>
    `;
}

window.saveAdminPromptPaySettings = async function() {
    if (isStaticConsoleHost()) {
        showToast('🔒 กรุณาตั้งค่าผ่านเซิร์ฟเวอร์ Backend');
        return;
    }
    const userStr = localStorage.getItem('shenall_user');
    const userData = userStr ? JSON.parse(userStr) : null;
    const adminEmail = userData && userData.email ? userData.email : '';
    const promptPayId = (document.getElementById('adminPromptPayId')?.value || '').trim();
    const promptPayName = (document.getElementById('adminPromptPayName')?.value || '').trim() || 'Shenall Store';

    try {
        const res = await fetch(`${API_BASE_URL}/api/admin/payment-settings`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ adminEmail, promptPayId, promptPayName }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || 'บันทึกการตั้งค่าไม่สำเร็จ');
        showToast('✅ บันทึกหมายเลข PromptPay ร้านค้าแล้ว!');
        loadAdminDashboard();
    } catch (err) {
        showToast('❌ ' + (err && err.message ? err.message : 'บันทึก PromptPay ไม่สำเร็จ'));
    }
};

window.reviewSlipOrder = async function(orderId, decision) {
    if (!orderId) return;
    const userStr = localStorage.getItem('shenall_user');
    const userData = userStr ? JSON.parse(userStr) : null;
    const adminEmail = userData && userData.email ? userData.email : '';

    let reason = '';
    if (decision === 'reject') {
        const ok = await showConfirmModal({
            title: 'ยืนยันปฏิเสธสลิปโอนเงิน',
            message: 'หากปฏิเสธสลิป ลูกค้าจะยังไม่สามารถดาวน์โหลดแอปนี้ได้และต้องส่งสลิปใหม่',
            confirmText: 'ปฏิเสธสลิป',
            cancelText: 'ยกเลิก',
            danger: true
        });
        if (!ok) return;
        reason = 'ยอดเงินไม่เข้าบัญชีหรือสลิปไม่ถูกต้อง';
    } else {
        const ok = await showConfirmModal({
            title: 'อนุมัติสลิปและปลดล็อกแอป',
            message: 'ยืนยันว่าตรวจยอดโอนเข้า PromptPay แล้ว และต้องการปลดล็อกไฟล์ APK ให้ลูกค้าทันที?',
            confirmText: 'อนุมัติเลย',
            cancelText: 'ยกเลิก',
            danger: false
        });
        if (!ok) return;
    }

    try {
        const res = await fetch(`${API_BASE_URL}/api/admin/purchases/${encodeURIComponent(orderId)}/review`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ adminEmail, decision, reason }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || 'ดำเนินการไม่สำเร็จ');
        showToast(decision === 'approve' ? '✅ อนุมัติสลิปและปลดล็อกแอปให้ลูกค้าแล้ว!' : '❌ ปฏิเสธสลิปเรียบร้อยแล้ว');
        loadAdminDashboard();
    } catch (err) {
        showToast('❌ ' + (err && err.message ? err.message : 'ไม่สามารถอัปเดตสถานะสลิปได้'));
    }
};

function renderAIManagerPanel(aiStatus) {
    const panel = document.getElementById('admin-ai-manager-panel');
    if (!panel) return;

    const isStatic = isStaticConsoleHost();
    const configured = !isStatic && Boolean(aiStatus && aiStatus.configured);
    const autoOn = Boolean(aiStatus && aiStatus.autoApproveEnabled);
    const pendingCount = aiStatus ? aiStatus.pendingCount : 0;
    const recentLogs = (aiStatus && Array.isArray(aiStatus.recentLogs)) ? aiStatus.recentLogs : [];

    const logsHtml = recentLogs.length > 0
        ? `<div class="mt-4 pt-3 border-t border-indigo-100 space-y-1.5 max-h-36 overflow-y-auto">
            <div class="text-[11px] font-bold text-gray-500 uppercase tracking-wider mb-1">ประวัติการพิจารณาโดย AI Manager ล่าสุด</div>
            ${recentLogs.slice(0, 5).map(log => `
                <div class="text-xs flex items-center justify-between bg-white/80 px-3 py-1.5 rounded-lg border border-indigo-100/70">
                    <div class="truncate mr-2">
                        <span class="font-bold ${log.decision === 'approved' ? 'text-green-600' : 'text-red-600'}">${log.decision === 'approved' ? '✅ อนุมัติ' : '❌ ปฏิเสธ'}</span>
                        <span class="font-bold text-gray-800 ml-1">${escapeHtml(log.appName)}</span>
                        <span class="text-gray-500 ml-1">— ${escapeHtml(log.summary)}</span>
                    </div>
                    <span class="text-[10px] text-gray-400 shrink-0">${escapeHtml(log.riskLevel || '')}</span>
                </div>
            `).join('')}
        </div>`
        : '';

    const badgeClass = configured
        ? 'bg-green-100 text-green-700'
        : isStatic
            ? 'bg-slate-200 text-slate-700'
            : 'bg-amber-100 text-amber-800';
    const badgeText = configured
        ? 'ออนไลน์ • พร้อมตรวจสอบ'
        : isStatic
            ? '🔒 ซ่อนคีย์อย่างปลอดภัย (โหมดเว็บนิ่ง)'
            : 'รอ GEMINI_API_KEY ใน .env / Secrets';
    const descText = configured
        ? 'ตรวจสอบความปลอดภัย นโยบาย และอนุมัติแอปที่ส่งเข้ามาโดยอัตโนมัติแทนผู้ดูแลระบบ'
        : isStatic
            ? 'API Key จะไม่ถูกอัปโหลดขึ้น GitHub เพื่อความปลอดภัย — เมื่อเชื่อมต่อเซิร์ฟเวอร์ Backend ที่มีไฟล์ .env หรือ Secrets แล้ว AI Manager จะเปิดใช้งานอัตโนมัติ'
            : 'กรุณาตั้งค่า GEMINI_API_KEY ในไฟล์ .env บนเซิร์ฟเวอร์ หรือใน Settings > Secrets เพื่อให้ AI Manager ทำงานได้';
    const cardClass = configured
        ? 'bg-indigo-50/70 border-indigo-200'
        : isStatic
            ? 'bg-slate-50 border-slate-200'
            : 'bg-amber-50 border-amber-200';
    const iconClass = configured
        ? 'bg-indigo-600 text-white'
        : isStatic
            ? 'bg-slate-600 text-white'
            : 'bg-amber-500 text-white';

    panel.innerHTML = `
        <div class="rounded-2xl border ${cardClass} p-5 shadow-sm">
            <div class="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div class="flex items-start gap-3">
                    <div class="w-12 h-12 rounded-2xl ${iconClass} flex items-center justify-center text-2xl shrink-0">🤖</div>
                    <div>
                        <h3 class="text-base font-bold text-gray-900 flex flex-wrap items-center gap-2">
                            <span>ผู้จัดการระบบ AI (Shenall AI Manager)</span>
                            <span class="text-[10px] px-2.5 py-0.5 rounded-full font-bold ${badgeClass}">
                                ${badgeText}
                            </span>
                        </h3>
                        <p class="text-xs text-gray-600 mt-1">
                            ${descText}
                        </p>
                    </div>
                </div>
                <div class="flex flex-wrap items-center gap-3 shrink-0">
                    <label class="flex items-center space-x-2 bg-white px-3.5 py-2 rounded-xl border border-gray-200 ${isStatic ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer'} text-xs font-bold text-gray-700">
                        <input type="checkbox" ${autoOn ? 'checked' : ''} ${isStatic ? 'disabled' : ''} onchange="toggleAIManagerAutoApprove(this.checked)" class="w-4 h-4 text-indigo-600 rounded">
                        <span>อนุมัติอัตโนมัติ</span>
                    </label>
                    <button id="btnRunAIBatch" onclick="runAIManagerBatch('admin')" ${isStatic ? 'disabled' : ''} class="px-4 py-2.5 ${isStatic ? 'bg-slate-400 cursor-not-allowed' : 'bg-indigo-600 hover:bg-indigo-700'} text-white font-bold text-xs rounded-xl transition-colors shadow-sm">
                        ${isStatic ? '🔒 ต้องเชื่อมต่อเซิร์ฟเวอร์ AI' : `🤖 ให้ AI ตรวจทั้งหมดที่รออนุมัติ (${pendingCount})`}
                    </button>
                </div>
            </div>
            ${logsHtml}
        </div>
    `;
}

window.toggleAIManagerAutoApprove = async function(enabled) {
    if (isStaticConsoleHost()) {
        showToast('🔒 ฟีเจอร์ AI ต้องเชื่อมต่อเซิร์ฟเวอร์ Backend ที่มีไฟล์ .env / Secrets ก่อนครับ');
        return;
    }
    try {
        const res = await fetch(`${API_BASE_URL}/api/ai-manager/config`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ autoApproveEnabled: Boolean(enabled) }),
        });
        if (!res.ok) throw new Error('Config update failed');
        showToast(enabled ? '🤖 เปิดระบบ AI อนุมัติอัตโนมัติแล้ว' : 'ปิดระบบ AI อนุมัติอัตโนมัติชั่วคราว');
        loadAdminDashboard();
    } catch (err) {
        console.error(err);
        showToast('❌ อัปเดตการตั้งค่า AI Manager ไม่สำเร็จ');
    }
};

async function parseJsonResponseSafe(res) {
    const raw = await res.text();
    try {
        return JSON.parse(raw);
    } catch (e) {
        const preview = raw.trim().slice(0, 80);
        throw new Error(`เซิร์ฟเวอร์ตอบกลับไม่ใช่ JSON (HTTP ${res.status}${preview.startsWith('<') ? ' - หมดเวลาเชื่อมต่อหรือรีสตาร์ท' : ''})`);
    }
}

function buildCleanAIError(res, data, fallbackMsg) {
    const code = (data && data.code) || (res && res.status === 429 ? 'GEMINI_QUOTA_EXCEEDED' : 'AI_EXECUTION_ERROR');
    let msg = (data && data.error) || fallbackMsg || 'AI execution failed';
    if (typeof msg === 'string' && msg.trim().startsWith('{')) {
        if (res && res.status === 429 || msg.includes('RESOURCE_EXHAUSTED')) {
            msg = 'โควตา Gemini API (Free Tier) เต็มชั่วคราว กรุณารอสักครู่แล้วลองใหม่ หรือเลือก API Key แบบเปิด Billing ใน Settings > Secrets';
        } else {
            msg = fallbackMsg || 'ระบบ AI ขัดข้องชั่วคราว';
        }
    }
    const err = new Error(msg);
    err.code = code;
    err.status = res ? res.status : 500;
    if (data && data.retryAfterSeconds) err.retryAfterSeconds = data.retryAfterSeconds;
    return err;
}

window.runAIManagerBatch = async function(source = 'admin') {
    if (isStaticConsoleHost()) {
        showToast('🔒 ไม่เก็บ API Key บน GitHub Pages เพื่อความปลอดภัย กรุณาใช้งาน AI ผ่านเซิร์ฟเวอร์ Backend (.env / Secrets)');
        return;
    }
    showToast('🤖 AI Manager กำลังตรวจสอบแอปที่รออนุมัติ...');
    try {
        const res = await fetch(`${API_BASE_URL}/api/ai-manager/review-pending`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
        });
        const data = await parseJsonResponseSafe(res);
        if (!res.ok) {
            throw buildCleanAIError(res, data, 'AI Manager batch failed');
        }
        if (data.reviewedCount === 0) {
            showToast('ไม่มีแอปที่รออนุมัติในขณะนี้');
        } else {
            const approvedN = (data.results || []).filter(r => r.decision === 'approved').length;
            showToast(`🤖 AI Manager ตรวจเสร็จ ${data.reviewedCount} แอป (อนุมัติ ${approvedN} แอป)`);
        }
        if (source === 'admin') {
            loadAdminDashboard();
        } else {
            const userStr = localStorage.getItem('shenall_user');
            if (userStr) loadDeveloperApps(JSON.parse(userStr).email);
        }
    } catch (err) {
        if (err && (err.code === 'GEMINI_QUOTA_EXCEEDED' || err.code === 'GEMINI_KEY_MISSING' || err.code === 'GEMINI_KEY_INVALID')) {
            console.warn('AI Manager notice:', err.code, err.message);
            showToast('⚠️ ' + err.message);
        } else {
            console.warn('AI Manager batch warning:', err && err.message ? err.message : err);
            showToast('❌ AI Manager ขัดข้อง: ' + (err && err.message ? err.message : 'ไม่ทราบสาเหตุ'));
        }
    }
};

window.reviewAppWithAIManagerUI = async function(appId, source = 'admin') {
    if (isStaticConsoleHost()) {
        showToast('🔒 ไม่เก็บ API Key บน GitHub Pages เพื่อความปลอดภัย กรุณาใช้งาน AI ผ่านเซิร์ฟเวอร์ Backend (.env / Secrets)');
        return;
    }
    showToast('🤖 กำลังส่งให้ AI Manager พิจารณา...');
    try {
        const res = await fetch(`${API_BASE_URL}/api/ai-manager/review/${encodeURIComponent(appId)}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
        });
        const data = await parseJsonResponseSafe(res);
        if (!res.ok) {
            throw buildCleanAIError(res, data, 'AI review failed');
        }
        const verdict = data.review?.decision === 'approved' ? '✅ อนุมัติแล้ว' : '❌ ปฏิเสธแล้ว';
        showToast(`🤖 AI Manager: ${verdict} — ${data.review?.summary || ''}`);
        if (source === 'admin') {
            loadAdminDashboard();
        } else {
            const userStr = localStorage.getItem('shenall_user');
            if (userStr) loadDeveloperApps(JSON.parse(userStr).email);
        }
    } catch (err) {
        if (err && (err.code === 'GEMINI_QUOTA_EXCEEDED' || err.code === 'GEMINI_KEY_MISSING' || err.code === 'GEMINI_KEY_INVALID')) {
            console.warn('AI single review notice:', err.code, err.message);
            showToast('⚠️ ' + err.message);
        } else {
            console.warn('AI single review warning:', err && err.message ? err.message : err);
            showToast('❌ ไม่สามารถตรวจสอบด้วย AI ได้: ' + (err && err.message ? err.message : 'ไม่ทราบสาเหตุ'));
        }
    }
};

function renderAdminDashboardList() {
    const container = document.getElementById('admin-apps-container');
    const tabsEl = document.getElementById('admin-filter-tabs');
    const allApps = window.adminAppsList || [];
    if (!container) return;

    const counts = {
        pending: allApps.filter(a => a.status === 'pending').length,
        approved: allApps.filter(a => a.status === 'approved').length,
        rejected: allApps.filter(a => a.status === 'rejected').length,
        all: allApps.length
    };

    const filter = window.currentAdminFilter || 'pending';
    if (tabsEl) {
        const tabs = [
            { key: 'pending', label: `รออนุมัติ (${counts.pending})` },
            { key: 'approved', label: `อนุมัติแล้ว (${counts.approved})` },
            { key: 'rejected', label: `ปฏิเสธ (${counts.rejected})` },
            { key: 'all', label: `ทั้งหมด (${counts.all})` }
        ];
        tabsEl.innerHTML = tabs.map(t => {
            const active = filter === t.key;
            const cls = active
                ? 'bg-gray-900 text-white shadow-sm'
                : 'bg-white text-gray-600 border border-gray-200 hover:bg-gray-100';
            return `<button onclick="setAdminFilter('${t.key}')" class="px-4 py-2 rounded-full text-xs font-bold transition-colors ${cls}">${t.label}</button>`;
        }).join('');
    }

    const filteredApps = filter === 'all' ? allApps : allApps.filter(app => app.status === filter);

    if (filteredApps.length === 0) {
        container.innerHTML = `
            <div class="bg-green-50 text-green-600 rounded-3xl p-10 text-center border border-green-100">
                <div class="text-5xl mb-4">🎉</div>
                <h3 class="text-lg font-bold mb-1">ไม่มีรายการในหมวดนี้</h3>
                <p class="text-sm">ไม่มีแอปพลิเคชันที่ตรงกับตัวกรองในขณะนี้</p>
            </div>
        `;
        return;
    }

    container.innerHTML = '';
    filteredApps.forEach(app => {
        const safeId = escapeHtml(app.id);
        const fallbackEmoji = escapeHtml(app.icon || '📱');
        const displayIcon = app.iconUrl ? `<img src="${escapeHtml(app.iconUrl)}" class="w-full h-full object-cover" onerror="this.parentElement.textContent='${fallbackEmoji}'">` : fallbackEmoji;
        const statusBadge = app.status === 'approved'
            ? '<span class="text-[10px] bg-green-100 text-green-700 font-bold px-2 py-0.5 rounded-full ml-1">อนุมัติแล้ว</span>'
            : (app.status === 'rejected'
                ? '<span class="text-[10px] bg-red-100 text-red-700 font-bold px-2 py-0.5 rounded-full ml-1">ปฏิเสธแล้ว</span>'
                : '<span class="text-[10px] bg-orange-100 text-orange-700 font-bold px-2 py-0.5 rounded-full ml-1">รออนุมัติ</span>');

        const isLegacyMockApk = Boolean(app.apkUrl && String(app.apkUrl).startsWith('/api/mock-files/'));
        const apkLink = app.apkUrl && !app.apkUrl.startsWith('#')
            ? `<a href="${escapeHtml(app.apkUrl)}" target="_blank" rel="noopener noreferrer" class="text-[11px] font-bold ${isLegacyMockApk ? 'text-red-600' : 'text-blue-600'} hover:underline mr-3">${isLegacyMockApk ? '⚠️ ไฟล์เก่าชั่วคราว (กรุณาอัปโหลดใหม่ขึ้น R2)' : '📦 ตรวจสอบ/ดาวน์โหลดไฟล์'}</a>`
            : '';
        const privacyLink = app.privacyPolicyUrl
            ? `<a href="${escapeHtml(app.privacyPolicyUrl)}" target="_blank" rel="noopener noreferrer" class="text-[11px] text-gray-500 hover:underline">🔒 นโยบายความเป็นส่วนตัว</a>`
            : '';
        const aiVerdictHtml = app.aiReview && app.aiReview.summary
            ? `<p class="text-[11px] text-indigo-600 mt-1 font-medium">🤖 AI Manager: ${escapeHtml(app.aiReview.summary)}</p>`
            : '';

        container.innerHTML += `
            <div class="bg-white rounded-2xl shadow-sm border border-gray-200 p-5 hover:shadow-md transition-shadow">
                <div class="flex flex-col md:flex-row md:items-center justify-between gap-4">
                    <div class="flex items-start min-w-0">
                        <div class="w-16 h-16 ${escapeHtml(app.bgClass || 'bg-gray-200')} rounded-xl flex items-center justify-center overflow-hidden text-3xl mr-5 shadow-sm text-white border border-gray-100 shrink-0">${displayIcon}</div>
                        <div class="min-w-0">
                            <h4 class="font-bold text-base text-gray-900 flex flex-wrap items-center gap-1">
                                <span>${escapeHtml(app.name)}</span>
                                <span class="text-[10px] bg-gray-100 text-gray-500 px-2 py-0.5 rounded-full">${escapeHtml(app.category)} &gt; ${escapeHtml(app.subCategory || 'ทั่วไป')}</span>
                                ${statusBadge}
                            </h4>
                            <p class="text-xs text-gray-500 mt-1">ผู้พัฒนา: <span class="font-bold">${escapeHtml(app.developer)}</span> (${escapeHtml(app.developerEmail)})</p>
                            <p class="text-[11px] text-gray-400 mt-0.5 font-mono break-all">pkg: ${escapeHtml(app.package)} | v${escapeHtml(app.version || '1.0.0')} | ขนาด: ${escapeHtml(app.size)} | IAP: ${app.iapFeePercent ?? 0}% | Android: ${escapeHtml(app.androidVersion || '8.0 ขึ้นไป')}</p>
                            ${app.description ? `<p class="text-xs text-gray-600 mt-1.5 line-clamp-2">${escapeHtml(app.description)}</p>` : ''}
                            ${aiVerdictHtml}
                            ${app.status === 'rejected' && app.rejectionReason ? `<p class="text-xs text-red-600 mt-1 font-bold">เหตุผลที่ปฏิเสธ: ${escapeHtml(app.rejectionReason)}</p>` : ''}
                            <div class="mt-1.5 flex flex-wrap items-center">${apkLink}${privacyLink}</div>
                        </div>
                    </div>
                    <div class="flex flex-wrap gap-2 shrink-0">
                        ${app.status === 'pending' ? `<button onclick="reviewAppWithAIManagerUI('${safeId}', 'admin')" class="px-4 py-2.5 bg-indigo-50 text-indigo-600 font-bold text-sm rounded-xl hover:bg-indigo-100 transition-colors shadow-sm">🤖 ให้ AI ตรวจ</button>` : ''}
                        ${app.status !== 'approved' ? `<button onclick="approveApp('${safeId}')" class="px-5 py-2.5 bg-green-50 text-green-600 font-bold text-sm rounded-xl hover:bg-green-100 transition-colors shadow-sm">✅ อนุมัติ</button>` : ''}
                        ${app.status !== 'rejected' ? `<button onclick="openRejectBox('${safeId}')" class="px-5 py-2.5 bg-red-50 text-red-600 font-bold text-sm rounded-xl hover:bg-red-100 transition-colors shadow-sm">${app.status === 'approved' ? '🚫 นำแอปออก (ผิดกฎ)' : '❌ ปฏิเสธ'}</button>` : ''}
                    </div>
                </div>
                <div id="reject-box-${safeId}" class="hidden mt-4 pt-4 border-t border-gray-100 flex flex-col sm:flex-row gap-2">
                    <input type="text" id="reject-reason-${safeId}" placeholder="ระบุเหตุผลที่ปฏิเสธ หรือนำแอปออก (เช่น ผิดนโยบาย, ไฟล์ไม่สมบูรณ์)..." class="flex-1 border border-gray-300 rounded-xl px-4 py-2 text-sm focus:border-red-500 outline-none">
                    <button onclick="confirmRejectApp('${safeId}')" class="px-4 py-2 bg-red-600 text-white font-bold text-xs rounded-xl hover:bg-red-700 transition-colors">${app.status === 'approved' ? 'ยืนยันนำแอปออก' : 'ยืนยันปฏิเสธ'}</button>
                    <button onclick="document.getElementById('reject-box-${safeId}').classList.add('hidden')" class="px-4 py-2 bg-gray-100 text-gray-600 font-bold text-xs rounded-xl hover:bg-gray-200 transition-colors">ยกเลิก</button>
                </div>
            </div>
        `;
    });
}

function renderThreeAIAgentsPanel(overview, reportsList) {
    const panel = document.getElementById('admin-ai-suite-panel');
    if (!panel || !overview) return;

    const tab = window.currentAISuiteTab || 'policy';
    const configured = Boolean(overview.configured);
    const openReports = (reportsList || []).filter(r => r.status === 'open');
    const policy = overview.policy || {};
    const ranking = overview.ranking || {};
    const accounting = overview.accounting || {};

    const subAgentsList = (subAgents, fallbackLabels) => {
        const items = Array.isArray(subAgents) && subAgents.length > 0 ? subAgents : fallbackLabels;
        return `
            <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 mb-4">
                ${items.map(s => `
                    <div class="p-3 rounded-xl border border-gray-200 bg-gray-50">
                        <div class="flex items-center justify-between mb-1">
                            <span class="text-[10px] font-black text-blue-600">Sub-AI ${escapeHtml(s.step)}</span>
                            <span class="text-[10px] font-bold px-2 py-0.5 rounded-full ${s.status === 'done' ? 'bg-green-100 text-green-700' : 'bg-gray-200 text-gray-600'}">${s.status === 'done' ? 'เสร็จสิ้น' : 'พร้อมรัน'}</span>
                        </div>
                        <div class="text-xs font-bold text-gray-900">${escapeHtml(s.name)}</div>
                        <div class="text-[11px] text-gray-500 mt-0.5">${escapeHtml(s.detail || '-')}</div>
                    </div>
                `).join('')}
            </div>
        `;
    };

    const penaltyColor = (tier) => {
        if (tier === 'P4_BAN_DEV') return 'bg-red-700 text-white';
        if (tier === 'P3_REVENUE_HOLD') return 'bg-red-100 text-red-700';
        if (tier === 'P2_TAKEDOWN') return 'bg-orange-100 text-orange-700';
        if (tier === 'P1_WARN') return 'bg-amber-100 text-amber-800';
        return 'bg-green-100 text-green-700';
    };

    let tabBodyHtml = '';
    if (tab === 'policy') {
        const cases = Array.isArray(policy.cases) ? policy.cases : [];
        const fallbackSubs = [
            { step: '1.1', name: 'AI อ่านกฎมาตรฐาน', status: 'idle', detail: 'รอโหลดกฎ R1-R6' },
            { step: '1.2', name: 'AI รับคำร้องตรวจสอบ', status: 'idle', detail: `ค้างตรวจ ${openReports.length} รายการ` },
            { step: '1.3', name: 'AI รวบรวมคำร้องตรวจสอบ', status: 'idle', detail: 'จัดกลุ่มตามแอปและค่าย' },
            { step: '1.4', name: 'AI เข้าตรวจพร้อมลงโทษ', status: 'idle', detail: 'ระดับ P1-P4' },
        ];
        tabBodyHtml = `
            <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
                <div>
                    <h4 class="text-sm font-black text-gray-900">AI 1: ผู้พิทักษ์กฎและบทลงโทษ (Shenall Policy Guardian)</h4>
                    <p class="text-xs text-gray-500">คำร้องเปิดรอตรวจ: <strong>${openReports.length}</strong> • ตรวจล่าสุด: ${policy.lastRunAt ? new Date(policy.lastRunAt).toLocaleString('th-TH') : 'ยังไม่เคยรัน'}</p>
                </div>
                <button onclick="runAIAgentChief('policy')" class="px-4 py-2.5 bg-red-600 text-white text-xs font-bold rounded-xl hover:bg-red-700 transition-colors shadow-sm shrink-0">
                    ⚖️ สั่ง AI 1 ตรวจกฎ &amp; ลงโทษ
                </button>
            </div>
            ${subAgentsList(policy.subAgents, fallbackSubs)}
            ${openReports.length > 0 ? `
                <div class="mb-4">
                    <div class="text-xs font-bold text-gray-700 mb-2">คำร้องเรียนรอตรวจสอบ (${openReports.length})</div>
                    <div class="space-y-2 max-h-40 overflow-y-auto">
                        ${openReports.map(r => `
                            <div class="p-2.5 rounded-xl bg-red-50/70 border border-red-100 flex items-center justify-between gap-2 text-xs">
                                <div class="min-w-0">
                                    <span class="font-bold text-red-700">[${escapeHtml(r.category)}]</span>
                                    <span class="font-bold text-gray-900 ml-1">${escapeHtml(r.appName)}</span>
                                    <span class="text-gray-600 ml-1">— ${escapeHtml(r.reason)}</span>
                                </div>
                                <span class="text-[10px] text-gray-400 shrink-0">${escapeHtml(r.reporterEmail)}</span>
                            </div>
                        `).join('')}
                    </div>
                </div>
            ` : ''}
            <div>
                <div class="text-xs font-bold text-gray-700 mb-2">ผลการพิจารณาและลงโทษล่าสุด (${cases.length} เคส)</div>
                ${cases.length === 0
                    ? '<div class="text-xs text-gray-400 p-4 rounded-xl bg-gray-50 text-center">ยังไม่มีประวัติการตรวจ — กดปุ่มสั่ง AI 1 เพื่อเริ่มตรวจสอบกฎและคำร้องทั้งหมด</div>'
                    : `<div class="space-y-2 max-h-56 overflow-y-auto">
                        ${cases.map(c => `
                            <div class="p-3 rounded-xl border border-gray-100 bg-gray-50 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                                <div class="min-w-0">
                                    <div class="font-bold text-gray-900">${escapeHtml(c.appName)} <span class="text-gray-400 font-normal">(${escapeHtml(c.developer)})</span></div>
                                    <div class="text-gray-600 mt-0.5">${escapeHtml(c.summary)} • ${escapeHtml(c.actionTaken)}</div>
                                </div>
                                <span class="text-[10px] font-black px-2.5 py-1 rounded-full shrink-0 ${penaltyColor(c.penaltyTier)}">${escapeHtml(c.penaltyTier)}</span>
                            </div>
                        `).join('')}
                    </div>`
                }
            </div>
        `;
    } else if (tab === 'ranking') {
        const catStats = Array.isArray(ranking.categoryStats) ? ranking.categoryStats : [];
        const rankedApps = Array.isArray(ranking.rankings) ? ranking.rankings : [];
        const fallbackSubs = [
            { step: '2.1', name: 'AI ตรวจยอดนิยม & ดาวน์โหลด (เว็บ/แอป)', status: 'idle', detail: 'แยกยอดช่องทางเว็บและแอป' },
            { step: '2.2', name: 'AI ตรวจยอดรีวิวและคะแนน', status: 'idle', detail: 'รวบรวมดาวและจำนวนรีวิว' },
            { step: '2.3', name: 'AI รวบรวมยอดตามหมวดหมู่', status: 'idle', detail: 'แอปพลิเคชัน / เกม / เครื่องมือ' },
            { step: '2.4', name: 'AI สรุปยอดและปรับขึ้นอันดับสโตร์', status: 'idle', detail: 'จัดอันดับ Top 10 & ฟีด' },
        ];
        tabBodyHtml = `
            <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
                <div>
                    <h4 class="text-sm font-black text-gray-900">AI 2: ตรวจยอดนิยมและจัดอันดับ (Shenall Ranking Strategist)</h4>
                    <p class="text-xs text-gray-500">${escapeHtml(ranking.aiSummary || 'รวบรวมยอดเว็บ/แอป รีวิว และจัดอันดับตามหมวดหมู่')}</p>
                </div>
                <button onclick="runAIAgentChief('ranking')" class="px-4 py-2.5 bg-blue-600 text-white text-xs font-bold rounded-xl hover:bg-blue-700 transition-colors shadow-sm shrink-0">
                    📈 สั่ง AI 2 ตรวจยอด &amp; ปรับอันดับ
                </button>
            </div>
            ${subAgentsList(ranking.subAgents, fallbackSubs)}
            ${catStats.length > 0 ? `
                <div class="grid grid-cols-1 md:grid-cols-3 gap-3 mb-4">
                    ${catStats.map(cs => `
                        <div class="p-3.5 rounded-xl border border-blue-100 bg-blue-50/50 text-xs">
                            <div class="font-black text-gray-900 text-sm mb-1">${escapeHtml(cs.category)} (${cs.appCount} แอป)</div>
                            <div class="text-gray-600">เว็บ: <strong>${Number(cs.webDownloads || 0).toLocaleString()}</strong> • แอป: <strong>${Number(cs.appDownloads || 0).toLocaleString()}</strong></div>
                            <div class="text-gray-600">รีวิว: <strong>${Number(cs.reviewCount || 0).toLocaleString()}</strong> • เฉลี่ย ⭐ ${cs.avgRating || 0}</div>
                            <div class="text-[11px] text-blue-700 font-bold mt-1 truncate">อันดับ 1: ${escapeHtml(cs.topAppName)}</div>
                        </div>
                    `).join('')}
                </div>
            ` : ''}
            <div>
                <div class="text-xs font-bold text-gray-700 mb-2">อันดับแอปบนสโตร์ล่าสุด (${rankedApps.length} แอป)</div>
                ${rankedApps.length === 0
                    ? '<div class="text-xs text-gray-400 p-4 rounded-xl bg-gray-50 text-center">ยังไม่มีข้อมูลจัดอันดับ — กดปุ่มสั่ง AI 2 เพื่อคำนวณยอดและจัดอันดับขึ้นสโตร์</div>'
                    : `<div class="overflow-x-auto max-h-64 overflow-y-auto border border-gray-100 rounded-xl">
                        <table class="w-full text-left text-xs">
                            <thead class="bg-gray-50 text-gray-500 font-bold border-b border-gray-100">
                                <tr>
                                    <th class="p-2.5">อันดับ</th>
                                    <th class="p-2.5">แอป / หมวด</th>
                                    <th class="p-2.5">โหลดเว็บ / แอป</th>
                                    <th class="p-2.5">รีวิว</th>
                                    <th class="p-2.5">คะแนน AI</th>
                                </tr>
                            </thead>
                            <tbody class="divide-y divide-gray-100">
                                ${rankedApps.map(r => `
                                    <tr>
                                        <td class="p-2.5 font-black text-blue-600">#${r.trendingRank} <span class="text-[10px] text-gray-400">(หมวด #${r.categoryRank})</span></td>
                                        <td class="p-2.5">
                                            <div class="font-bold text-gray-900">${escapeHtml(r.appName)}</div>
                                            <div class="text-[10px] text-gray-500">${escapeHtml(r.category)} • ${escapeHtml(r.auditNote)}</div>
                                        </td>
                                        <td class="p-2.5 font-mono">${Number(r.webDownloads || 0).toLocaleString()} / ${Number(r.appDownloads || 0).toLocaleString()}</td>
                                        <td class="p-2.5">⭐ ${r.rating} (${Number(r.reviewCount || 0).toLocaleString()})</td>
                                        <td class="p-2.5 font-black text-gray-900">${r.rankScore}</td>
                                    </tr>
                                `).join('')}
                            </tbody>
                        </table>
                    </div>`
                }
            </div>
        `;
    } else {
        const studios = Array.isArray(accounting.studios) ? accounting.studios : [];
        const fallbackSubs = [
            { step: '3.1', name: 'AI คำนวณรายได้และหักเปอร์เซ็นต์', status: 'idle', detail: 'Paid 15% / Free+IAP 10-20%' },
            { step: '3.2', name: 'AI ตรวจสิทธิและแจกจ่ายรายได้ถูกต้อง', status: 'idle', detail: 'ตรวจสอบเคสระงับจ่ายจาก AI 1' },
            { step: '3.3', name: 'AI สรุปยอดบัญชีแต่ละค่ายผู้สร้าง', status: 'idle', detail: 'แยกงบค่ายผู้พัฒนา' },
        ];
        const statusBadge = (st) => {
            if (st === 'held_for_violation') return '<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-red-100 text-red-700">ระงับจ่าย (ผิดกฎ)</span>';
            if (st === 'approved_for_payout') return '<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-green-100 text-green-700">อนุมัติจ่าย</span>';
            return '<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-gray-100 text-gray-500">ไม่มีรายได้</span>';
        };
        tabBodyHtml = `
            <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
                <div>
                    <h4 class="text-sm font-black text-gray-900">AI 3: บัญชีและการแจกจ่ายรายได้ค่าย (Shenall Treasury Accountant)</h4>
                    <p class="text-xs text-gray-500">${escapeHtml(accounting.aiSummary || 'คำนวณยอดรายได้ หักเปอร์เซ็นต์สโตร์ และสรุปยอดจ่ายแต่ละค่ายผู้สร้าง')}</p>
                </div>
                <button onclick="runAIAgentChief('accounting')" class="px-4 py-2.5 bg-emerald-600 text-white text-xs font-bold rounded-xl hover:bg-emerald-700 transition-colors shadow-sm shrink-0">
                    💰 สั่ง AI 3 ปิดงบ &amp; แจกจ่ายรายได้
                </button>
            </div>
            <div id="monthlyAutoPayoutCard" class="mb-4 rounded-2xl border border-indigo-200 bg-indigo-50/60 p-4">
                <div class="text-xs text-indigo-800 font-bold">กำลังโหลดสถานะโอนอัตโนมัติรายเดือน (Stripe Connect)...</div>
            </div>
            ${subAgentsList(accounting.subAgents, fallbackSubs)}
            <div class="grid grid-cols-2 md:grid-cols-4 gap-3 mb-4 text-xs">
                <div class="p-3 rounded-xl bg-gray-50 border border-gray-100">
                    <div class="text-gray-500">รายได้รวมทั้งสโตร์</div>
                    <div class="text-base font-black text-gray-900 mt-0.5">฿${Number(accounting.totalGrossRevenue || 0).toLocaleString()}</div>
                </div>
                <div class="p-3 rounded-xl bg-blue-50 border border-blue-100">
                    <div class="text-blue-700">หัก % ค่าสโตร์</div>
                    <div class="text-base font-black text-blue-800 mt-0.5">฿${Number(accounting.totalStoreFees || 0).toLocaleString()}</div>
                </div>
                <div class="p-3 rounded-xl bg-emerald-50 border border-emerald-100">
                    <div class="text-emerald-700">จ่ายสุทธิให้ค่าย</div>
                    <div class="text-base font-black text-emerald-800 mt-0.5">฿${Number(accounting.totalNetPayout || 0).toLocaleString()}</div>
                </div>
                <div class="p-3 rounded-xl bg-red-50 border border-red-100">
                    <div class="text-red-700">ระงับจ่าย (ผิดกฎ)</div>
                    <div class="text-base font-black text-red-800 mt-0.5">฿${Number(accounting.totalHeldAmount || 0).toLocaleString()}</div>
                </div>
            </div>
            <div>
                <div class="text-xs font-bold text-gray-700 mb-2">สรุปงบการเงิน &amp; โอนจ่ายแยกตามค่ายผู้สร้าง (${studios.length} ค่าย)</div>
                ${studios.length === 0
                    ? '<div class="text-xs text-gray-400 p-4 rounded-xl bg-gray-50 text-center">ยังไม่มีข้อมูลบัญชี — กดปุ่มสั่ง AI 3 เพื่อคำนวณและสรุปยอดแต่ละค่าย</div>'
                    : `<div class="overflow-x-auto max-h-72 overflow-y-auto border border-gray-100 rounded-xl">
                        <table class="w-full text-left text-xs">
                            <thead class="bg-gray-50 text-gray-500 font-bold border-b border-gray-100">
                                <tr>
                                    <th class="p-2.5">ค่ายผู้สร้าง &amp; บัญชีรับเงิน</th>
                                    <th class="p-2.5">ยอดรวม</th>
                                    <th class="p-2.5">หัก % (10%/5%/IAP)</th>
                                    <th class="p-2.5">จ่ายสุทธิ</th>
                                    <th class="p-2.5">สถานะ / โอนจ่าย</th>
                                </tr>
                            </thead>
                            <tbody class="divide-y divide-gray-100">
                                ${studios.map((st, idx) => {
                                    const feeSum = Number(st.platformFee || 0) + Number(st.promoFee || 0) + Number(st.iapFee || 0);
                                    const emailKey = String(st.developerEmail || '').trim().toLowerCase();
                                    const devPayout = (window.adminDevPayoutMap && window.adminDevPayoutMap[emailKey]) || {};
                                    const accNo = (devPayout.payoutAccountNumber || '').trim();
                                    const bankTitle = devPayout.payoutMethod === 'bank' ? (devPayout.payoutBankName || 'บัญชีธนาคาร') : 'PromptPay';
                                    const paidList = (window.adminPayoutHistory || []).filter(p => String(p.developerEmail || '').trim().toLowerCase() === emailKey);
                                    const alreadyPaidSum = paidList.reduce((s, p) => s + Number(p.amount || 0), 0);
                                    const accHtml = accNo
                                        ? `<div class="text-[10px] text-emerald-700 font-semibold mt-0.5">💳 ${escapeHtml(bankTitle)}: <span class="font-mono">${escapeHtml(accNo)}</span> (${escapeHtml(devPayout.payoutAccountName || st.studioName)})</div>`
                                        : `<div class="text-[10px] text-amber-600 font-semibold mt-0.5">⚠️ ค่ายนี้ยังไม่ผูกบัญชีรับเงิน</div>`;
                                    const paidSummary = alreadyPaidSum > 0
                                        ? `<div class="text-[10px] text-blue-600 font-bold mt-0.5">โอนแล้วรวม ฿${alreadyPaidSum.toLocaleString()}</div>`
                                        : '';
                                    const canPay = st.payoutStatus === 'approved_for_payout' && Number(st.netPayout || 0) > 0 && accNo;
                                    const payBtn = canPay
                                        ? `<button type="button" onclick="openAdminPayoutModalByIndex(${idx})" class="mt-1.5 px-2.5 py-1 bg-emerald-600 text-white text-[10px] font-bold rounded-lg hover:bg-emerald-700 transition-colors whitespace-nowrap">💸 ยืนยันโอน &amp; แนบสลิป</button>`
                                        : '';
                                    return `
                                    <tr>
                                        <td class="p-2.5">
                                            <div class="font-bold text-gray-900">${escapeHtml(st.studioName)} (${st.appCount} แอป)</div>
                                            <div class="text-[10px] text-gray-500">${escapeHtml(st.breakdownNote)}</div>
                                            ${accHtml}
                                        </td>
                                        <td class="p-2.5 font-mono">฿${Number(st.grossRevenue || 0).toLocaleString()}</td>
                                        <td class="p-2.5 font-mono text-gray-600">-฿${feeSum.toLocaleString()}</td>
                                        <td class="p-2.5 font-mono font-bold text-emerald-700">฿${Number(st.netPayout || 0).toLocaleString()}${paidSummary}</td>
                                        <td class="p-2.5">${statusBadge(st.payoutStatus)}<div>${payBtn}</div></td>
                                    </tr>`;
                                }).join('')}
                            </tbody>
                        </table>
                    </div>`
                }
            </div>
            ${Array.isArray(window.adminPayoutHistory) && window.adminPayoutHistory.length > 0 ? `
                <div class="mt-4 pt-4 border-t border-gray-100">
                    <div class="text-xs font-bold text-gray-700 mb-2">🧾 ประวัติการโอนจ่ายล่าสุด (${window.adminPayoutHistory.length} รายการ)</div>
                    <div class="space-y-2 max-h-48 overflow-y-auto">
                        ${window.adminPayoutHistory.slice(0, 10).map(p => {
                            const dateStr = p.paidAt ? new Date(p.paidAt).toLocaleString('th-TH', { dateStyle: 'short', timeStyle: 'short' }) : '-';
                            const slipBtn = p.slipUrl
                                ? `<button type="button" onclick="openPayoutSlipModal('${escapeHtml(p.slipUrl)}')" class="text-[10px] font-bold text-blue-600 bg-blue-50 border border-blue-200 px-2 py-0.5 rounded-lg hover:bg-blue-100">🧾 ดูสลิป</button>`
                                : '';
                            return `
                                <div class="flex items-center justify-between gap-2 text-xs bg-gray-50 px-3 py-2 rounded-xl border border-gray-100">
                                    <div class="truncate">
                                        <span class="font-bold text-gray-900">${escapeHtml(p.studioName || p.developerEmail)}</span>
                                        <span class="text-gray-500 ml-1">• ${escapeHtml(p.payoutBankName)} (${escapeHtml(p.payoutAccountNumber)})</span>
                                        <span class="text-[10px] text-gray-400 ml-1">${escapeHtml(dateStr)}</span>
                                    </div>
                                    <div class="flex items-center gap-2 shrink-0">
                                        <span class="font-mono font-bold text-emerald-700">฿${Number(p.amount || 0).toLocaleString()}</span>
                                        ${slipBtn}
                                    </div>
                                </div>
                            `;
                        }).join('')}
                    </div>
                </div>
            ` : ''}
        `;
    }

    const notice = window.__aiSuiteNotice || null;
    const noticeHtml = notice
        ? `<div class="mb-4 p-3.5 rounded-xl border ${notice.type === 'quota' ? 'bg-amber-50 border-amber-200 text-amber-900' : 'bg-red-50 border-red-200 text-red-900'} flex items-start justify-between gap-3 text-xs">
                <div class="leading-relaxed">
                    <span class="font-bold">${notice.type === 'quota' ? '⏳ แจ้งเตือนโควตา AI (Free Tier)' : '⚠️ แจ้งเตือนระบบ AI'}:</span>
                    <span class="ml-1">${escapeHtml(notice.message)}</span>
                </div>
                <button onclick="window.__aiSuiteNotice = null; renderThreeAIAgentsPanel(window.latestAISuiteOverview, window.latestAdminReports);" class="text-xs font-bold opacity-70 hover:opacity-100 px-1.5 py-0.5 shrink-0">✕</button>
           </div>`
        : '';

    panel.innerHTML = `
        <div class="bg-white rounded-2xl border border-gray-200 p-5 shadow-sm">
            <div class="flex flex-col md:flex-row md:items-center justify-between gap-3 pb-4 border-b border-gray-100 mb-4">
                <div>
                    <h3 class="text-base font-black text-gray-900">🧠 ศูนย์บัญชาการ AI ตรวจสอบ 3 ตัวใหญ่</h3>
                    <p class="text-xs text-gray-500 mt-0.5">${configured ? 'พร้อมสั่งการ AI ทั้ง 3 สายงานพร้อม Sub-AI ประจำสาย' : isStaticConsoleHost() ? 'API Key ถูกซ่อนไม่ให้อัปโหลดขึ้น GitHub เพื่อความปลอดภัย — เชื่อมต่อเซิร์ฟเวอร์ที่มี .env เพื่อสั่งรัน AI' : 'กรุณาตั้งค่า GEMINI_API_KEY ใน .env บนเซิร์ฟเวอร์ หรือ Settings > Secrets ก่อนสั่งรัน AI'}</p>
                </div>
                <button onclick="runAIAgentChief('run-all')" ${isStaticConsoleHost() ? 'disabled' : ''} class="px-4 py-2.5 ${isStaticConsoleHost() ? 'bg-slate-400 cursor-not-allowed' : 'bg-gray-900 hover:bg-gray-800'} text-white text-xs font-bold rounded-xl transition-colors shadow-sm shrink-0">
                    ${isStaticConsoleHost() ? '🔒 ต้องเชื่อมต่อเซิร์ฟเวอร์ AI' : '⚡ รันทั้ง 3 AI พร้อมกัน'}
                </button>
            </div>
            ${noticeHtml}
            <div class="flex flex-wrap gap-2 mb-4">
                <button onclick="setAISuiteTab('policy')" class="px-3.5 py-2 rounded-xl text-xs font-bold transition-colors ${tab === 'policy' ? 'bg-red-600 text-white shadow-sm' : 'bg-gray-100 text-gray-700 hover:bg-gray-200'}">
                    ⚖️ AI 1: ตรวจกฎ &amp; ลงโทษ ${openReports.length > 0 ? `(${openReports.length})` : ''}
                </button>
                <button onclick="setAISuiteTab('ranking')" class="px-3.5 py-2 rounded-xl text-xs font-bold transition-colors ${tab === 'ranking' ? 'bg-blue-600 text-white shadow-sm' : 'bg-gray-100 text-gray-700 hover:bg-gray-200'}">
                    📈 AI 2: ตรวจยอด &amp; จัดอันดับ
                </button>
                <button onclick="setAISuiteTab('accounting')" class="px-3.5 py-2 rounded-xl text-xs font-bold transition-colors ${tab === 'accounting' ? 'bg-emerald-600 text-white shadow-sm' : 'bg-gray-100 text-gray-700 hover:bg-gray-200'}">
                    💰 AI 3: บัญชี &amp; รายได้ค่าย
                </button>
            </div>
            ${tabBodyHtml}
        </div>
    `;
    if (tab === 'accounting') {
        loadMonthlyPayoutSchedule();
    }
}

window.__monthlyPayoutConfirmArmed = false;

window.loadMonthlyPayoutSchedule = async function() {
    const card = document.getElementById('monthlyAutoPayoutCard');
    if (!card) return;
    const userStr = localStorage.getItem('shenall_user');
    const user = userStr ? JSON.parse(userStr) : null;
    if (!user || !user.email) return;
    try {
        const res = await fetch(`${API_BASE_URL}/api/admin/payouts/monthly-schedule?adminEmail=${encodeURIComponent(user.email)}`, { cache: 'no-store' });
        if (!res.ok) {
            card.innerHTML = `<div class="text-xs text-amber-800 font-semibold">ไม่สามารถโหลดสถานะโอนอัตโนมัติได้</div>`;
            return;
        }
        const d = await res.json();
        window.__monthlyPayoutState = d;
        renderMonthlyPayoutCard(d, window.__monthlyPayoutPreview || null);
    } catch {
        card.innerHTML = `<div class="text-xs text-amber-800 font-semibold">ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์เพื่อเช็กตารางโอนอัตโนมัติได้</div>`;
    }
};

function renderMonthlyPayoutCard(d, preview) {
    const card = document.getElementById('monthlyAutoPayoutCard');
    if (!card || !d) return;
    const enabled = Boolean(d.autoMonthlyPayoutEnabled);
    const bal = d.balance || {};
    const availText = bal.availableBaht !== null && bal.availableBaht !== undefined
        ? `฿${Number(bal.availableBaht).toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
        : '-';
    const pendText = bal.pendingBaht !== null && bal.pendingBaht !== undefined
        ? `฿${Number(bal.pendingBaht).toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
        : '-';
    const lastSum = d.lastRunSummary;
    const lastRunHtml = lastSum
        ? `<div class="text-[11px] text-indigo-900/80 mt-2">รอบล่าสุด (${escapeHtml(lastSum.monthKey || '-')}): โอนสำเร็จ <strong>${Number(lastSum.transferredCount || 0)}</strong> ค่าย (รวม <strong>฿${Number(lastSum.totalTransferred || 0).toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</strong>)${lastSum.waitingBalanceCount ? ` · รอยอดพร้อมใช้ ${Number(lastSum.waitingBalanceCount)} ค่าย` : ''}${lastSum.failedCount ? ` · ล้มเหลว ${Number(lastSum.failedCount)} ค่าย` : ''}</div>`
        : '';

    const balWarnHtml = bal.error
        ? `<div class="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5 mt-2">⚠️ ${escapeHtml(bal.error)}</div>`
        : '';

    const previewItems = preview && Array.isArray(preview.items) ? preview.items : null;
    const previewBadge = (el) => {
        if (el === 'ready') return '<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800">พร้อมโอน</span>';
        if (el === 'already_paid_this_month') return '<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-100 text-blue-700">โอนรอบนี้แล้ว</span>';
        if (el === 'not_connected') return '<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800">ยังไม่เชื่อม Stripe</span>';
        if (el === 'below_minimum') return '<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-200 text-slate-700">ต่ำกว่าขั้นต่ำ</span>';
        if (el === 'held_only') return '<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-red-100 text-red-700">ระงับจ่าย</span>';
        return '<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-gray-100 text-gray-500">ไม่มียอดค้าง</span>';
    };
    const previewHtml = previewItems
        ? `<div class="mt-3 bg-white rounded-xl border border-indigo-100 overflow-x-auto">
                <div class="px-3 py-2 border-b border-indigo-100 flex items-center justify-between text-[11px]">
                    <span class="font-bold text-indigo-950">ตัวอย่างยอดจ่ายจริงจากรายการ Stripe เดือน ${escapeHtml(preview.monthKey || '')} (ส่วนแบ่ง 85%)</span>
                    <span class="font-bold text-emerald-700">พร้อมโอนรวม ฿${Number(preview.totalReadyBaht || 0).toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                </div>
                ${previewItems.length === 0
                    ? '<div class="p-3 text-xs text-gray-400 text-center">ยังไม่มีรายการซื้อผ่าน Stripe ที่มียอดค้างจ่าย</div>'
                    : `<table class="w-full text-left text-[11px]">
                        <thead class="bg-indigo-50/50 text-gray-600">
                            <tr>
                                <th class="p-2">ค่าย</th>
                                <th class="p-2">ยอดขายจริง (Stripe)</th>
                                <th class="p-2">ส่วนแบ่ง 85%</th>
                                <th class="p-2">ค้างจ่ายจริง</th>
                                <th class="p-2">สถานะ</th>
                            </tr>
                        </thead>
                        <tbody class="divide-y divide-gray-100">
                            ${previewItems.map((it) => `
                                <tr>
                                    <td class="p-2">
                                        <div class="font-bold text-gray-900">${escapeHtml(it.studioName)}</div>
                                        <div class="text-[10px] text-gray-500">${escapeHtml(it.developerEmail)}</div>
                                    </td>
                                    <td class="p-2 font-mono">฿${Number(it.grossStripeBaht || 0).toFixed(2)} (${Number(it.purchaseCount || 0)})</td>
                                    <td class="p-2 font-mono">฿${Number(it.netEarnedBaht || 0).toFixed(2)}</td>
                                    <td class="p-2 font-mono font-bold text-emerald-700">฿${Number(it.owedBaht || 0).toFixed(2)}</td>
                                    <td class="p-2">
                                        ${previewBadge(it.eligibility)}
                                        <div class="text-[10px] text-gray-500 mt-0.5">${escapeHtml(it.reason || '')}</div>
                                    </td>
                                </tr>
                            `).join('')}
                        </tbody>
                    </table>`}
            </div>
            ${Array.isArray(preview.directItems) && preview.directItems.length > 0
                ? `<div class="mt-3 bg-white rounded-xl border border-sky-200 overflow-x-auto">
                        <div class="px-3 py-2 border-b border-sky-100 bg-sky-50/70 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                            <span class="font-bold text-sky-950">กระเป๋าพร้อมเพย์ผู้ดูแล (ยอดต่ำกว่า ฿10 · เข้าบัญชี ${escapeHtml(preview.directRecipientName || 'นายวรากร ไฮ้สุวรรณ์')})</span>
                            <span class="font-bold text-sky-800">ค้างจ่ายสะสมรวม ฿${Number(preview.totalDirectOwedBaht || 0).toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                        </div>
                        <table class="w-full text-left text-[11px]">
                            <thead class="bg-sky-50/40 text-gray-600">
                                <tr>
                                    <th class="p-2">ค่าย</th>
                                    <th class="p-2">ยอดขายจริง</th>
                                    <th class="p-2">ส่วนแบ่ง 85% / สโตร์ 15%</th>
                                    <th class="p-2">ค้างจ่ายสะสม</th>
                                    <th class="p-2">จัดการ</th>
                                </tr>
                            </thead>
                            <tbody class="divide-y divide-gray-100">
                                ${preview.directItems.map((it, idx) => `
                                    <tr>
                                        <td class="p-2">
                                            <div class="font-bold text-gray-900">${escapeHtml(it.studioName)}</div>
                                            <div class="text-[10px] text-gray-500">${escapeHtml(it.developerEmail)}</div>
                                        </td>
                                        <td class="p-2 font-mono">฿${Number(it.grossDirectBaht || 0).toFixed(2)} (${Number(it.purchaseCount || 0)})</td>
                                        <td class="p-2 font-mono text-[10px]">
                                            <span class="text-emerald-700 font-bold">฿${Number(it.netEarnedBaht || 0).toFixed(2)}</span> / <span class="text-gray-500">฿${Number(it.storeFeeBaht || 0).toFixed(2)}</span>
                                        </td>
                                        <td class="p-2 font-mono font-bold text-sky-800">฿${Number(it.owedBaht || 0).toFixed(2)}</td>
                                        <td class="p-2">
                                            ${it.owedBaht > 0
                                                ? (it.readyToPayout
                                                    ? `<button type="button" onclick="openDirectPayoutModalByIndex(${idx})" class="px-2.5 py-1 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-[10px] font-bold cursor-pointer">โอน &amp; แนบสลิป</button>`
                                                    : `<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-600">สะสมรอครบ ฿${Number(preview.minPayoutBaht || 10).toFixed(0)}</span>`)
                                                : '<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700">เคลียร์แล้ว</span>'}
                                        </td>
                                    </tr>
                                `).join('')}
                            </tbody>
                        </table>
                        <div class="px-3 py-1.5 text-[10px] text-sky-800/80 bg-sky-50/40 border-t border-sky-100">
                            ตัดยอดทุกสิ้นเดือน (23:59 น.) · โอนวันที่ 1 ของทุกเดือนพร้อม Stripe (ภายในวันที่ 1–5) — คำนวณจากออเดอร์จริงที่ตรวจสลิปผ่านแล้ว ถ้ายอดสะสมไม่ถึง ฿${Number(preview.minPayoutBaht || 10).toFixed(0)} จะทบไปรอบเดือนถัดไป
                        </div>
                   </div>`
                : ''}`
        : '';

    const armed = Boolean(window.__monthlyPayoutConfirmArmed);
    card.innerHTML = `
        <div class="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div>
                <div class="flex flex-wrap items-center gap-2">
                    <span class="text-xs font-black text-indigo-950">🗓️ รอบโอนจ่ายผู้พัฒนา (ทุกวันที่ 1 ของเดือน · ตัดยอดสิ้นเดือน 23:59 น.)</span>
                    <span class="px-2 py-0.5 rounded-full text-[10px] font-bold ${enabled ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-200 text-slate-700'}">
                        ${enabled ? 'เปิดทำงานอัตโนมัติ' : 'หยุดชั่วคราว'}
                    </span>
                </div>
                <div class="text-[11px] text-indigo-900/80 mt-1 flex flex-wrap gap-x-4 gap-y-1">
                    <span>รอบถัดไป: <strong>${escapeHtml(d.nextPayoutDateLabel || '-')}</strong> (เวลาไทย · เผื่อดำเนินการ 1–5)</span>
                    <span>ขั้นต่ำต่อรอบ: <strong>฿${Number(d.minPayoutBaht || 10).toFixed(2)}</strong> (ต่ำกว่าทบเดือนหน้า)</span>
                    <span>ยอดพร้อมใช้ Stripe: <strong class="text-emerald-700">${availText}</strong></span>
                    <span>ยอดขาเข้า (รอเคลียร์): <strong>${pendText}</strong></span>
                </div>
                ${lastRunHtml}
                ${balWarnHtml}
            </div>
            <div class="flex flex-wrap items-center gap-2 shrink-0">
                <button type="button" onclick="toggleMonthlyAutoPayout(${!enabled})" class="px-3 py-1.5 rounded-xl text-[11px] font-bold cursor-pointer transition-colors ${enabled ? 'bg-white border border-indigo-200 text-indigo-800 hover:bg-indigo-100' : 'bg-emerald-600 text-white hover:bg-emerald-700'}">
                    ${enabled ? 'หยุดชั่วคราว' : 'เปิดอัตโนมัติ'}
                </button>
                <button type="button" onclick="runMonthlyStripePayout(true)" class="px-3 py-1.5 rounded-xl text-[11px] font-bold bg-white border border-indigo-200 text-indigo-700 hover:bg-indigo-100 cursor-pointer transition-colors">
                    🔍 ดูยอดจ่ายจริง
                </button>
                <button type="button" onclick="handleMonthlyPayoutTriggerClick()" class="px-3 py-1.5 rounded-xl text-[11px] font-bold cursor-pointer transition-colors ${armed ? 'bg-red-600 hover:bg-red-700 text-white' : 'bg-indigo-600 hover:bg-indigo-700 text-white'}">
                    ${armed ? 'ยืนยันโอนจริงทันที?' : '⚡ โอนรอบนี้ทันที'}
                </button>
            </div>
        </div>
        ${previewHtml}
    `;
}

window.toggleMonthlyAutoPayout = async function(nextEnabled) {
    const userStr = localStorage.getItem('shenall_user');
    const user = userStr ? JSON.parse(userStr) : null;
    if (!user || !user.email) return;
    try {
        const res = await fetch(`${API_BASE_URL}/api/admin/payouts/monthly-schedule`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ adminEmail: user.email, autoMonthlyPayoutEnabled: Boolean(nextEnabled) }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || 'บันทึกไม่สำเร็จ');
        showToast(nextEnabled ? 'เปิดโอนจ่ายอัตโนมัติทุกวันที่ 1 ของเดือนแล้ว' : 'หยุดโอนจ่ายอัตโนมัติชั่วคราวแล้ว');
        loadMonthlyPayoutSchedule();
    } catch (err) {
        showToast('❌ ' + (err.message || 'บันทึกการตั้งค่าไม่สำเร็จ'));
    }
};

window.handleMonthlyPayoutTriggerClick = function() {
    if (!window.__monthlyPayoutConfirmArmed) {
        window.__monthlyPayoutConfirmArmed = true;
        renderMonthlyPayoutCard(window.__monthlyPayoutState, window.__monthlyPayoutPreview || null);
        showToast('กดปุ่มสีแดงอีกครั้งเพื่อยืนยันการโอนจริงผ่าน Stripe');
        setTimeout(() => {
            if (window.__monthlyPayoutConfirmArmed) {
                window.__monthlyPayoutConfirmArmed = false;
                if (window.__monthlyPayoutState) {
                    renderMonthlyPayoutCard(window.__monthlyPayoutState, window.__monthlyPayoutPreview || null);
                }
            }
        }, 6000);
        return;
    }
    window.__monthlyPayoutConfirmArmed = false;
    window.runMonthlyStripePayout(false);
};

window.runMonthlyStripePayout = async function(dryRun) {
    const userStr = localStorage.getItem('shenall_user');
    const user = userStr ? JSON.parse(userStr) : null;
    if (!user || !user.email) return;
    try {
        showToast(dryRun ? 'กำลังคำนวณยอดจริงจากรายการ Stripe...' : 'กำลังดำเนินการโอนจ่ายผ่าน Stripe...');
        const res = await fetch(`${API_BASE_URL}/api/admin/payouts/monthly-run`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ adminEmail: user.email, dryRun: Boolean(dryRun) }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || 'ดำเนินการไม่สำเร็จ');
        if (dryRun) {
            window.__monthlyPayoutPreview = data;
            renderMonthlyPayoutCard(window.__monthlyPayoutState || {}, data);
            showToast(`คำนวณยอดจริงเสร็จสิ้น · พร้อมโอน ฿${Number(data.totalReadyBaht || 0).toFixed(2)}`);
        } else {
            window.__monthlyPayoutPreview = null;
            showToast(`✅ โอนสำเร็จ ${Number(data.transferredCount || 0)} ค่าย (รวม ฿${Number(data.totalTransferred || 0).toFixed(2)})`);
            if (typeof loadAdminPayoutHistory === 'function') await loadAdminPayoutHistory();
            await loadMonthlyPayoutSchedule();
        }
    } catch (err) {
        showToast('❌ ' + (err.message || 'ดำเนินการไม่สำเร็จ'));
    }
};

window.runAIAgentChief = async function(target) {
    if (isStaticConsoleHost()) {
        showToast('🔒 ไม่เก็บ API Key บน GitHub Pages เพื่อความปลอดภัย กรุณาใช้งาน AI ผ่านเซิร์ฟเวอร์ Backend (.env / Secrets)');
        return;
    }
    if (window.__aiSuiteRunning) {
        showToast('⏳ กำลังประมวลผล AI อยู่ กรุณารอสักครู่...');
        return;
    }

    const labelMap = {
        policy: '⚖️ AI 1 กำลังอ่านกฎ รวบรวมคำร้อง และตรวจสอบบทลงโทษ...',
        ranking: '📈 AI 2 กำลังตรวจยอดเว็บ/แอป รีวิว และปรับอันดับหมวดหมู่...',
        accounting: '💰 AI 3 กำลังคำนวณส่วนแบ่ง หักเปอร์เซ็นต์ และปิดงบค่าย...',
        'run-all': '⚡ กำลังรัน AI 1/3: ตรวจกฎและบทลงโทษ...',
    };
    const endpointMap = {
        policy: '/api/ai-agents/policy/run',
        ranking: '/api/ai-agents/ranking/run',
        accounting: '/api/ai-agents/accounting/run',
    };

    const callAgentEndpoint = async (endpoint) => {
        const res = await fetch(`${API_BASE_URL}${endpoint}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
        });
        const data = await parseJsonResponseSafe(res);
        if (!res.ok) {
            throw buildCleanAIError(res, data, 'AI execution failed');
        }
        return data;
    };

    window.__aiSuiteRunning = true;
    window.__aiSuiteNotice = null;
    showToast(labelMap[target] || 'กำลังสั่งงาน AI...');
    try {
        if (target === 'run-all') {
            await callAgentEndpoint('/api/ai-agents/policy/run');
            showToast('⚡ AI 1 เสร็จแล้ว — กำลังรัน AI 2/3: ตรวจยอดและจัดอันดับ...');
            await callAgentEndpoint('/api/ai-agents/ranking/run');
            showToast('⚡ AI 2 เสร็จแล้ว — กำลังรัน AI 3/3: คำนวณบัญชีและรายได้ค่าย...');
            await callAgentEndpoint('/api/ai-agents/accounting/run');
        } else {
            await callAgentEndpoint(endpointMap[target]);
        }
        showToast('✅ ประมวลผล AI เสร็จสมบูรณ์และบันทึกผลแล้ว!');
        await loadAdminDashboard();
    } catch (err) {
        const code = err && err.code ? err.code : 'AI_EXECUTION_ERROR';
        const msg = err && err.message ? err.message : 'สั่งงาน AI ไม่สำเร็จ';
        const isQuotaOrConfig = code === 'GEMINI_QUOTA_EXCEEDED' || code === 'GEMINI_KEY_MISSING' || code === 'GEMINI_KEY_INVALID';
        console.warn('AI Chief notice:', code, msg);
        window.__aiSuiteNotice = {
            type: code === 'GEMINI_QUOTA_EXCEEDED' ? 'quota' : 'error',
            message: msg,
        };
        if (window.latestAISuiteOverview) {
            renderThreeAIAgentsPanel(window.latestAISuiteOverview, window.latestAdminReports);
        }
        showToast((isQuotaOrConfig ? '⚠️ ' : '❌ ') + msg);
    } finally {
        window.__aiSuiteRunning = false;
    }
};

window.loadAdminDashboard = async function() {
    const container = document.getElementById('admin-apps-container');
    if (!container) return;

    container.innerHTML = '<div class="text-center py-8 text-sm text-gray-500">กำลังโหลดข้อมูลแอปพลิเคชัน...</div>';

    try {
        const isStatic = isStaticConsoleHost();
        const userStr = localStorage.getItem('shenall_user');
        const userObj = userStr ? JSON.parse(userStr) : null;
        const adminEmail = userObj && userObj.email ? String(userObj.email).trim().toLowerCase() : '';
        const [appsRes, aiStatusRes, aiOverviewRes, reportsRes, payoutAccRes, payoutsRes, payCfgRes, adminPurchasesRes] = await Promise.all([
            fetch(`${API_BASE_URL}/api/apps`, { cache: 'no-store' }),
            isStatic ? Promise.resolve(null) : fetch(`${API_BASE_URL}/api/ai-manager/status`).catch(() => null),
            isStatic ? Promise.resolve(null) : fetch(`${API_BASE_URL}/api/ai-agents/overview`).catch(() => null),
            isStatic ? Promise.resolve(null) : fetch(`${API_BASE_URL}/api/reports`).catch(() => null),
            isStatic ? Promise.resolve(null) : fetch(`${API_BASE_URL}/api/admin/developer-payout-accounts`).catch(() => null),
            isStatic ? Promise.resolve(null) : fetch(`${API_BASE_URL}/api/payouts`).catch(() => null),
            isStatic ? Promise.resolve(null) : fetch(`${API_BASE_URL}/api/payments/config`, { cache: 'no-store' }).catch(() => null),
            (!isStatic && adminEmail) ? fetch(`${API_BASE_URL}/api/admin/purchases?adminEmail=${encodeURIComponent(adminEmail)}`, { cache: 'no-store' }).catch(() => null) : Promise.resolve(null),
        ]);
        if (!appsRes || !appsRes.ok) throw new Error('Failed to load apps');
        window.adminAppsList = await appsRes.json();
        const aiStatus = aiStatusRes && aiStatusRes.ok ? await aiStatusRes.json() : null;
        window.latestAISuiteOverview = aiOverviewRes && aiOverviewRes.ok ? await aiOverviewRes.json() : null;
        window.latestAdminReports = reportsRes && reportsRes.ok ? await reportsRes.json() : [];
        const payoutAccData = payoutAccRes && payoutAccRes.ok ? await payoutAccRes.json() : null;
        window.adminDevPayoutMap = (payoutAccData && payoutAccData.accounts) ? payoutAccData.accounts : {};
        window.adminPayoutHistory = (payoutsRes && payoutsRes.ok) ? await payoutsRes.json() : [];
        const payCfg = payCfgRes && payCfgRes.ok ? await payCfgRes.json() : null;
        const adminPurchases = adminPurchasesRes && adminPurchasesRes.ok ? await adminPurchasesRes.json() : [];
        renderAdminPromptPayPanel(payCfg, adminPurchases);
        renderAIManagerPanel(aiStatus);
        renderThreeAIAgentsPanel(window.latestAISuiteOverview, window.latestAdminReports);
        renderAdminDashboardList();
    } catch (error) {
        console.error('Error loading admin dashboard:', error);
        container.innerHTML = '<div class="text-center py-10 bg-white rounded-2xl border border-gray-200"><p class="text-sm font-bold text-gray-800 mb-1">ไม่สามารถเชื่อมต่อข้อมูลได้</p><p class="text-xs text-gray-500 mb-4">กรุณาตรวจสอบอินเทอร์เน็ตแล้วลองใหม่อีกครั้ง</p><button onclick="loadAdminDashboard()" class="px-5 py-2 bg-slate-900 text-white text-xs font-bold rounded-full cursor-pointer">ลองใหม่อีกครั้ง</button></div>';
    }
};

window.openAdminPayoutModalByIndex = function(idx) {
    const studios = window.latestAISuiteOverview && window.latestAISuiteOverview.accounting && Array.isArray(window.latestAISuiteOverview.accounting.studios)
        ? window.latestAISuiteOverview.accounting.studios
        : [];
    const st = studios[idx];
    if (!st) return;
    const emailKey = String(st.developerEmail || '').trim().toLowerCase();
    const devPayout = (window.adminDevPayoutMap && window.adminDevPayoutMap[emailKey]) || {};
    const bankTitle = devPayout.payoutMethod === 'bank' ? (devPayout.payoutBankName || 'บัญชีธนาคาร') : 'PromptPay (พร้อมเพย์)';
    const accNo = devPayout.payoutAccountNumber || '';
    const accHolder = devPayout.payoutAccountName || st.studioName || '-';

    window.__pendingAdminPayoutTarget = {
        developerEmail: emailKey,
        studioName: st.studioName || emailKey,
        payoutMethod: devPayout.payoutMethod === 'bank' ? 'bank' : 'promptpay',
        payoutBankName: bankTitle,
        payoutAccountNumber: accNo,
        payoutAccountName: accHolder,
    };

    document.getElementById('adminPayoutStudioName').innerText = st.studioName || '-';
    document.getElementById('adminPayoutEmail').innerText = emailKey || '-';
    document.getElementById('adminPayoutBankInfo').innerText = bankTitle;
    document.getElementById('adminPayoutAccNo').innerText = accNo || 'ยังไม่ระบุ';
    document.getElementById('adminPayoutAccHolder').innerText = `ชื่อบัญชี: ${accHolder}`;
    document.getElementById('adminPayoutAmount').value = String(Number(st.netPayout || 0));
    document.getElementById('adminPayoutNote').value = '';
    const slipInput = document.getElementById('adminPayoutSlipInput');
    if (slipInput) slipInput.value = '';

    const sBadge = document.getElementById('adminPayoutStripeBadge');
    const sDesc = document.getElementById('adminPayoutStripeDesc');
    const sBtn = document.getElementById('adminPayoutStripeBtn');
    const stripeActive = Boolean(devPayout.stripeAccountId && (devPayout.stripePayoutsEnabled || devPayout.stripeOnboardingStatus === 'active'));
    if (sBadge && sDesc && sBtn) {
        if (stripeActive) {
            sBadge.className = 'text-[10px] px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-bold';
            sBadge.innerText = 'พร้อมโอนอัตโนมัติ';
            sDesc.innerText = `เชื่อมบัญชี ${devPayout.stripeAccountId} แล้ว สามารถกดโอนจ่ายออกผ่าน Stripe ได้ทันที`;
            sBtn.classList.remove('hidden');
            sBtn.disabled = false;
        } else if (devPayout.stripeAccountId) {
            sBadge.className = 'text-[10px] px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 font-bold';
            sBadge.innerText = 'รอยืนยันตัวตน';
            sDesc.innerText = `ผู้พัฒนาเริ่มเชื่อม ${devPayout.stripeAccountId} แล้วแต่ยังไม่เสร็จ — ใช้โอนเองด้านล่างได้ชั่วคราว`;
            sBtn.classList.add('hidden');
        } else {
            sBadge.className = 'text-[10px] px-2 py-0.5 rounded-full bg-gray-200 text-gray-700 font-bold';
            sBadge.innerText = 'ยังไม่เชื่อมต่อ';
            sDesc.innerText = 'ค่ายนี้ยังไม่ได้เชื่อม Stripe Connect — แนะนำให้ผู้พัฒนาเชื่อมในหน้าโปรไฟล์ หรือโอนเองด้านล่าง';
            sBtn.classList.add('hidden');
        }
    }

    const modal = document.getElementById('adminPayoutModal');
    if (modal) {
        modal.classList.remove('hidden');
        modal.classList.add('flex');
    }
};

window.openDirectPayoutModalByIndex = function(idx) {
    const preview = window.__monthlyPayoutPreview;
    const it = preview && Array.isArray(preview.directItems) ? preview.directItems[idx] : null;
    if (!it) return;
    const emailKey = String(it.developerEmail || '').trim().toLowerCase();
    const devPayout = (window.adminDevPayoutMap && window.adminDevPayoutMap[emailKey]) || {};
    const bankTitle = devPayout.payoutMethod === 'bank' ? (devPayout.payoutBankName || 'บัญชีธนาคาร') : 'PromptPay (พร้อมเพย์)';
    const accNo = devPayout.payoutAccountNumber || '';
    const accHolder = devPayout.payoutAccountName || it.studioName || '-';
    const recipientName = (preview && preview.directRecipientName) || 'นายวรากร ไฮ้สุวรรณ์';

    window.__pendingAdminPayoutTarget = {
        developerEmail: emailKey,
        studioName: it.studioName || emailKey,
        payoutMethod: devPayout.payoutMethod === 'bank' ? 'bank' : 'promptpay',
        payoutBankName: bankTitle,
        payoutAccountNumber: accNo,
        payoutAccountName: accHolder,
    };

    document.getElementById('adminPayoutStudioName').innerText = it.studioName || '-';
    document.getElementById('adminPayoutEmail').innerText = emailKey || '-';
    document.getElementById('adminPayoutBankInfo').innerText = bankTitle;
    document.getElementById('adminPayoutAccNo').innerText = accNo || 'ยังไม่ระบุ';
    document.getElementById('adminPayoutAccHolder').innerText = `ชื่อบัญชี: ${accHolder}`;
    document.getElementById('adminPayoutAmount').value = Number(it.owedBaht || 0).toFixed(2);
    document.getElementById('adminPayoutNote').value = `จ่ายยอดสะสมจากกระเป๋าพร้อมเพย์ผู้ดูแล (< ฿10)`;
    const slipInput = document.getElementById('adminPayoutSlipInput');
    if (slipInput) slipInput.value = '';

    const sBadge = document.getElementById('adminPayoutStripeBadge');
    const sDesc = document.getElementById('adminPayoutStripeDesc');
    const sBtn = document.getElementById('adminPayoutStripeBtn');
    if (sBadge && sDesc && sBtn) {
        sBadge.className = 'text-[10px] px-2 py-0.5 rounded-full bg-sky-100 text-sky-800 font-bold';
        sBadge.innerText = 'โอนจากบัญชีผู้ดูแล';
        sDesc.innerText = `ยอดนี้เก็บอยู่ในบัญชี ${recipientName} กรุณาโอนผ่านแอปธนาคารและแนบสลิปด้านล่าง`;
        sBtn.classList.add('hidden');
        sBtn.disabled = true;
    }

    const modal = document.getElementById('adminPayoutModal');
    if (modal) {
        modal.classList.remove('hidden');
        modal.classList.add('flex');
    }
};

window.copyTextWithToast = function(text, msg) {
    if (!text) return;
    navigator.clipboard?.writeText(text).then(() => showToast(msg || 'คัดลอกแล้ว')).catch(() => {});
};

window.submitAdminStripePayout = async function() {
    const target = window.__pendingAdminPayoutTarget;
    if (!target) return;
    const amount = parseFloat(document.getElementById('adminPayoutAmount')?.value || '0');
    if (!amount || amount < 1) {
        showToast('กรุณาระบุจำนวนเงินอย่างน้อย ฿1.00');
        return;
    }
    const note = (document.getElementById('adminPayoutNote')?.value || '').trim();
    const ok = await showConfirmModal({
        title: 'ยืนยันโอนเงินผ่าน Stripe Connect',
        message: `ระบบจะโอนเงินจำนวน ฿${amount.toLocaleString('en-US', { minimumFractionDigits: 2 })} จากบัญชี Stripe ของสโตร์ไปยังค่าย ${target.studioName} ทันที`,
        confirmText: 'ยืนยันโอนทันที',
        cancelText: 'ยกเลิก'
    });
    if (!ok) return;
    const btn = document.getElementById('adminPayoutStripeBtn');
    const orig = btn ? btn.innerText : '';
    if (btn) { btn.disabled = true; btn.innerText = 'กำลังโอนผ่าน Stripe...'; }
    try {
        const adminUser = JSON.parse(localStorage.getItem('shenall_user') || '{}');
        const res = await fetch(`${API_BASE_URL}/api/admin/payouts/stripe-transfer`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                developerEmail: target.developerEmail,
                studioName: target.studioName,
                amount,
                note,
                paidBy: adminUser.email || '',
            }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || 'โอนจ่ายผ่าน Stripe ไม่สำเร็จ');
        showToast(`✅ โอนเงิน ฿${amount.toLocaleString()} ผ่าน Stripe สำเร็จ! (${data.transferId || ''})`);
        closeAdminPayoutModal();
        loadAdminDashboard();
    } catch (err) {
        showToast('❌ ' + (err && err.message ? err.message : 'โอนจ่ายผ่าน Stripe ไม่สำเร็จ'));
    } finally {
        if (btn) { btn.disabled = false; btn.innerText = orig; }
    }
};

window.closeAdminPayoutModal = function() {
    const modal = document.getElementById('adminPayoutModal');
    if (modal) {
        modal.classList.add('hidden');
        modal.classList.remove('flex');
    }
    window.__pendingAdminPayoutTarget = null;
};

window.copyAdminPayoutNumber = function() {
    const accNo = window.__pendingAdminPayoutTarget && window.__pendingAdminPayoutTarget.payoutAccountNumber;
    if (!accNo) return;
    navigator.clipboard.writeText(accNo).then(() => {
        showToast(`คัดลอกเลข ${accNo} แล้ว`);
    }).catch(() => {});
};

window.submitAdminPayoutConfirmation = async function() {
    const target = window.__pendingAdminPayoutTarget;
    if (!target) return;
    const amount = parseFloat(document.getElementById('adminPayoutAmount')?.value || '0');
    if (!amount || amount <= 0) {
        showToast('กรุณาระบุจำนวนเงินที่โอนให้ถูกต้อง');
        return;
    }
    const note = (document.getElementById('adminPayoutNote')?.value || '').trim();
    const slipInput = document.getElementById('adminPayoutSlipInput');
    const btn = document.getElementById('adminPayoutSubmitBtn');
    const origText = btn ? btn.innerText : '';
    if (btn) {
        btn.disabled = true;
        btn.innerText = 'กำลังบันทึก...';
    }
    try {
        let slipUrl = '';
        if (slipInput && slipInput.files && slipInput.files[0]) {
            showToast('กำลังอัปโหลดสลิปโอนเงิน...');
            const optSlip = await optimizeImageForUpload(slipInput.files[0], 1080, 1200 * 1024);
            const uploaded = await uploadToR2(optSlip, null, 3, null);
            if (uploaded) slipUrl = uploaded;
        }
        const adminUser = JSON.parse(localStorage.getItem('shenall_user') || '{}');
        const res = await fetch(`${API_BASE_URL}/api/payouts/confirm`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                ...target,
                amount,
                slipUrl,
                note,
                paidBy: adminUser.email || '',
            }),
        });
        const data = await res.json();
        if (!res.ok) {
            throw new Error(data.error || 'บันทึกการโอนจ่ายไม่สำเร็จ');
        }
        showToast(`✅ บันทึกโอนเงิน ฿${amount.toLocaleString()} ให้ ${target.studioName} แล้ว`);
        closeAdminPayoutModal();
        loadAdminDashboard();
        if (window.__monthlyPayoutPreview && typeof window.runMonthlyStripePayout === 'function') {
            window.runMonthlyStripePayout(true);
        }
    } catch (err) {
        showToast('❌ ' + (err && err.message ? err.message : 'เกิดข้อผิดพลาดในการบันทึก'));
    } finally {
        if (btn) {
            btn.disabled = false;
            btn.innerText = origText;
        }
    }
};

window.openRejectBox = function(appId) {
    const box = document.getElementById(`reject-box-${appId}`);
    if (box) {
        box.classList.remove('hidden');
        const input = document.getElementById(`reject-reason-${appId}`);
        if (input) input.focus();
    }
};

window.approveApp = async function(appId, explicitName) {
    const appObj = (window.adminAppsList || []).find(a => a.id === appId);
    const appName = explicitName || (appObj ? appObj.name : 'แอปพลิเคชัน');
    const ok = await showConfirmModal({
        title: 'ยืนยันการอนุมัติแอป',
        message: `ยืนยันการอนุมัติแอป "${appName}" ให้แสดงบนสโตร์?`,
        confirmText: 'อนุมัติเลย',
        cancelText: 'ยกเลิก',
        danger: false
    });
    if (!ok) return;
    showToast(`กำลังอนุมัติแอป ${appName}...`);

    try {
        const response = await fetch(`${API_BASE_URL}/api/apps/${encodeURIComponent(appId)}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ status: 'approved', rejectionReason: '' })
        });

        if (!response.ok) throw new Error('Approve failed');

        showToast(`✅ อนุมัติแอป ${appName} สำเร็จ!`);
        loadAdminDashboard();
    } catch (error) {
        console.error(error);
        showToast('❌ เกิดข้อผิดพลาดในการอนุมัติแอป');
    }
};

window.confirmRejectApp = async function(appId) {
    const reasonInput = document.getElementById(`reject-reason-${appId}`);
    const reason = reasonInput ? reasonInput.value.trim() : '';
    await window.rejectApp(appId, undefined, reason || 'ข้อมูลหรือไฟล์ยังไม่ผ่านเกณฑ์การตรวจสอบ');
};

window.rejectApp = async function(appId, explicitName, rejectionReason = '') {
    const appObj = (window.adminAppsList || []).find(a => a.id === appId);
    const appName = explicitName || (appObj ? appObj.name : 'แอปพลิเคชัน');
    if (!rejectionReason) {
        const ok = await showConfirmModal({
            title: 'ยืนยันการปฏิเสธแอป',
            message: `ยืนยันการปฏิเสธแอป "${appName}"?`,
            confirmText: 'ปฏิเสธแอป',
            cancelText: 'ยกเลิก',
            danger: true
        });
        if (!ok) return;
    }
    showToast(`กำลังปฏิเสธแอป ${appName}...`);

    try {
        const response = await fetch(`${API_BASE_URL}/api/apps/${encodeURIComponent(appId)}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ status: 'rejected', rejectionReason })
        });

        if (!response.ok) throw new Error('Reject failed');

        showToast(`❌ ปฏิเสธแอป ${appName} แล้ว`);
        loadAdminDashboard();
    } catch (error) {
        console.error(error);
        showToast('❌ เกิดข้อผิดพลาดในการปฏิเสธแอป');
    }
};

// 🌟 ฟังก์ชันจัดการ Drag & Drop ส่วนลากวางไฟล์
function setupDragAndDrop(boxId, inputId, handleFn) {
    const box = document.getElementById(boxId);
    const input = document.getElementById(inputId);
    if (!box || !input) return;

    ['dragenter', 'dragover', 'dragleave', 'drop'].forEach(eventName => {
        box.addEventListener(eventName, (e) => { e.preventDefault(); e.stopPropagation(); }, false);
    });

    ['dragenter', 'dragover'].forEach(eventName => {
        box.addEventListener(eventName, () => {
            box.style.opacity = '0.5';
            box.style.transform = 'scale(0.98)';
            box.style.transition = 'all 0.2s';
        }, false);
    });

    ['dragleave', 'drop'].forEach(eventName => {
        box.addEventListener(eventName, () => {
            box.style.opacity = '1';
            box.style.transform = 'scale(1)';
        }, false);
    });

    box.addEventListener('drop', (e) => {
        const dt = e.dataTransfer;
        const files = dt.files;
        if (files && files.length > 0) {
            input.files = files;
            handleFn(input);
        }
    }, false);
}

function renderExistingScreenshots() {
    const existingScreenshotsContainer = document.getElementById('existing-screenshots-container');
    if (!existingScreenshotsContainer) return;
    if (window.screenshotsToKeep && window.screenshotsToKeep.length > 0) {
        existingScreenshotsContainer.classList.remove('hidden');
        existingScreenshotsContainer.classList.add('grid');
        existingScreenshotsContainer.innerHTML = window.screenshotsToKeep.map(url => `
            <div class="relative rounded-xl overflow-hidden border border-gray-200 h-20">
                <img src="${escapeHtml(url)}" class="w-full h-full object-cover" onerror="this.style.opacity='0.3'">
                <button type="button" onclick="deleteExistingScreenshot(this, '${escapeHtml(url)}')" class="absolute top-1 right-1 bg-red-500 text-white rounded-full p-1 hover:bg-red-600 active:scale-95 shadow-sm">
                    <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12"></path></svg>
                </button>
            </div>
        `).join('');
    } else {
        existingScreenshotsContainer.classList.add('hidden');
        existingScreenshotsContainer.classList.remove('grid');
        existingScreenshotsContainer.innerHTML = '';
    }
}

// 🌟 ระบบดึงข้อมูลเดิมมาใส่ฟอร์มและเข้าสู่โหมดแก้ไข
window.editApp = function(appId) {
    if (!window.developerApps) {
        showToast('กำลังโหลดข้อมูล กรุณาลองอีกครั้ง');
        return;
    }
    const app = window.developerApps.find(a => a.id === appId);
    if (!app) return;

    if (typeof window.resetAppForm === 'function') window.resetAppForm();
    window.screenshotsToKeep = app.screenshotUrls ? [...app.screenshotUrls] : [];
    window.editingAppId = appId;

    if (document.getElementById('devAppName')) document.getElementById('devAppName').value = app.name || '';
    if (document.getElementById('devAppLanguage') && app.language) {
        document.getElementById('devAppLanguage').value = app.language;
    }

    const typeRadios = document.querySelectorAll('input[name="appType"]');
    if (app.category === 'เกม') { if (typeRadios[1]) typeRadios[1].checked = true; }
    else { if (typeRadios[0]) typeRadios[0].checked = true; }

    const priceFree = document.getElementById('priceFree');
    const pricePaid = document.getElementById('pricePaid');
    if (app.priceType === 'paid') {
        if (pricePaid) pricePaid.checked = true;
        const priceInput = document.getElementById('devAppPriceValue');
        if (priceInput) priceInput.value = app.price ?? '';
    } else {
        if (priceFree) priceFree.checked = true;
        const iapRadios = document.querySelectorAll('input[name="iapDeduction"]');
        if (iapRadios.length > 0) {
            if (app.iapFeePercent === 20 && iapRadios[2]) iapRadios[2].checked = true;
            else if (app.iapFeePercent === 10 && iapRadios[1]) iapRadios[1].checked = true;
            else if (iapRadios[0]) iapRadios[0].checked = true;
        }
    }
    if (typeof window.togglePriceOptions === 'function') window.togglePriceOptions();
    if (typeof window.calculateRevenue === 'function') window.calculateRevenue();

    const categorySelect = document.getElementById('devAppCategory');
    if (categorySelect) categorySelect.value = app.category || 'แอปพลิเคชัน';

    if (typeof window.updateSubCategoryOptions === 'function') {
        window.updateSubCategoryOptions();
        const subSelect = document.getElementById('devAppSubCategory');
        if (subSelect && app.subCategory) subSelect.value = app.subCategory;
    }

    const shortDesc = document.getElementById('devAppShortDesc');
    if (shortDesc) shortDesc.value = app.shortDescription || app.description || '';

    const emailInput = document.getElementById('devContactEmail');
    if (emailInput) emailInput.value = app.contactEmail || app.developerEmail || '';

    const fullDescInput = document.getElementById('devAppFullDesc');
    if (fullDescInput) fullDescInput.value = app.fullDescription || app.description || '';

    // Step 3 fields
    if (Array.isArray(app.targetAgeGroups) && app.targetAgeGroups.length > 0) {
        document.querySelectorAll('input[name="targetAge"]').forEach(cb => {
            cb.checked = app.targetAgeGroups.includes(cb.value);
        });
    }
    document.querySelectorAll('input[name="hasAds"]').forEach(r => {
        r.checked = (r.value === (app.hasAds ? 'true' : 'false'));
    });
    const privacyInput = document.getElementById('devPrivacyPolicyUrl');
    if (privacyInput) privacyInput.value = app.privacyPolicyUrl || '';

    // Step 4 fields
    const packageInput = document.getElementById('devAppPackage');
    if (packageInput) packageInput.value = app.package || '';

    const versionInput = document.getElementById('devAppVersion');
    if (versionInput) versionInput.value = app.version || '';

    const universalCb = document.getElementById('isUniversalApk');
    if (universalCb) universalCb.checked = Boolean(app.isUniversalApk);

    const minAndroidSelect = document.getElementById('devMinAndroid');
    if (minAndroidSelect && app.androidVersion) minAndroidSelect.value = app.androidVersion;

    if (Array.isArray(app.supportedDevices) && app.supportedDevices.length > 0) {
        document.querySelectorAll('input[name="supportedDevice"]').forEach(cb => {
            cb.checked = app.supportedDevices.includes(cb.value);
        });
    }

    const appIconPreview = document.getElementById('appIconPreview');
    if (appIconPreview && app.iconUrl) {
        appIconPreview.innerHTML = `<img src="${escapeHtml(app.iconUrl)}" class="w-full h-full object-cover" onerror="this.parentElement.innerHTML='<span class=\\'text-[10px] text-red-500 font-bold text-center leading-tight px-1\\'>รูปหาย<br>อัปใหม่</span>'">`;
        appIconPreview.classList.remove('border-dashed', 'text-gray-400', 'bg-gray-50');
        appIconPreview.classList.add('border-blue-400', 'bg-white');
    }

    renderExistingScreenshots();

    const devScreenshotBox = document.getElementById('devScreenshotBox');
    if (devScreenshotBox && app.screenshotUrls && app.screenshotUrls.length > 0) {
        devScreenshotBox.classList.add('border-blue-400', 'bg-blue-50');
        devScreenshotBox.classList.remove('border-gray-300', 'border-dashed');
        const textSpan = document.getElementById('devScreenshotText');
        if (textSpan) textSpan.innerText = `มีรูปสกรีนช็อตเดิม ${app.screenshotUrls.length} ภาพ`;
    }

    const devVideoBox = document.getElementById('devVideoBox');
    if (devVideoBox && app.videoUrl) {
        devVideoBox.classList.add('border-blue-400', 'bg-blue-50');
        devVideoBox.classList.remove('border-gray-300', 'border-dashed');
        const textSpan = document.getElementById('devVideoText');
        if (textSpan) textSpan.innerText = `มีวิดีโอเดิมอยู่แล้ว`;
    }

    const devApkPreviewBox = document.getElementById('devApkPreviewBox');
    if (devApkPreviewBox && app.apkUrl) {
        const isLegacyMockApk = String(app.apkUrl).startsWith('/api/mock-files/');
        devApkPreviewBox.classList.remove('border-gray-300', 'border-dashed', 'border-blue-400', 'bg-blue-50', 'border-red-400', 'bg-red-50');
        devApkPreviewBox.classList.add(isLegacyMockApk ? 'border-red-400' : 'border-blue-400', isLegacyMockApk ? 'bg-red-50' : 'bg-blue-50');
        const devApkIcon = document.getElementById('devApkIcon');
        if (devApkIcon) devApkIcon.innerText = isLegacyMockApk ? '⚠️' : '✅';
        const devApkText = document.getElementById('devApkText');
        if (devApkText) {
            devApkText.innerText = isLegacyMockApk
                ? `ไฟล์ APK เดิมอยู่ที่เก็บชั่วคราว (${app.size || '0 MB'})`
                : `มีแอปพลิเคชันเดิมแล้ว (${app.size || '0 MB'})`;
        }
        const devApkSubText = document.getElementById('devApkSubText');
        if (devApkSubText) {
            devApkSubText.innerText = isLegacyMockApk
                ? 'กรุณาอัปโหลดไฟล์ APK ใหม่เพื่อย้ายขึ้นพื้นที่ถาวร R2 (แก้ปัญหาโหลดไม่สำเร็จ 404)'
                : 'อัปโหลดไฟล์ใหม่หากต้องการแก้ไข APK';
        }
    }

    const submitBtn = document.getElementById('btnSubmitApp');
    if (submitBtn) {
        submitBtn.innerHTML = `
            <svg class="w-6 h-6 mr-2" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z"></path></svg>
            บันทึกการแก้ไขข้อมูล (Update)
        `;
        submitBtn.onclick = window.updateAppDetailsOnly;
    }

    document.querySelectorAll('[id^="app-menu-"]').forEach(menu => menu.classList.add('hidden'));
    goToConsoleStep1();
};

window.resetAppForm = function() {
    window.editingAppId = null;
    window.screenshotsToKeep = [];

    if (document.getElementById('devAppName')) document.getElementById('devAppName').value = '';
    if (document.getElementById('devAppLanguage')) document.getElementById('devAppLanguage').value = 'ไทย (th-TH)';

    const typeRadios = document.querySelectorAll('input[name="appType"]');
    if (typeRadios[0]) typeRadios[0].checked = true;

    const categorySelect = document.getElementById('devAppCategory');
    if (categorySelect) categorySelect.value = 'แอปพลิเคชัน';
    if (typeof window.updateSubCategoryOptions === 'function') window.updateSubCategoryOptions();

    const contactInput = document.getElementById('devContactEmail');
    if (contactInput) contactInput.value = '';

    const shortDesc = document.getElementById('devAppShortDesc');
    if (shortDesc) shortDesc.value = '';
    const fullDescInput = document.getElementById('devAppFullDesc');
    if (fullDescInput) fullDescInput.value = '';

    document.querySelectorAll('input[name="targetAge"]').forEach(cb => {
        cb.checked = (cb.value === '13 - 17 ปี' || cb.value === '18 ปีขึ้นไป');
    });
    document.querySelectorAll('input[name="hasAds"]').forEach(r => {
        r.checked = (r.value === 'false');
    });
    const privacyInput = document.getElementById('devPrivacyPolicyUrl');
    if (privacyInput) privacyInput.value = '';

    const packageInput = document.getElementById('devAppPackage');
    if (packageInput) packageInput.value = '';
    const versionInput = document.getElementById('devAppVersion');
    if (versionInput) versionInput.value = '';

    const universalCb = document.getElementById('isUniversalApk');
    if (universalCb) universalCb.checked = false;
    const minAndroidSelect = document.getElementById('devMinAndroid');
    if (minAndroidSelect) minAndroidSelect.value = '8.0 ขึ้นไป';
    document.querySelectorAll('input[name="supportedDevice"]').forEach(cb => {
        cb.checked = (cb.value === 'สมาร์ทโฟน' || cb.value === 'แท็บเล็ต');
    });

    const priceFree = document.getElementById('priceFree');
    if (priceFree) priceFree.checked = true;
    const iapRadios = document.querySelectorAll('input[name="iapDeduction"]');
    if (iapRadios[0]) iapRadios[0].checked = true;
    if (document.getElementById('devAppPriceValue')) document.getElementById('devAppPriceValue').value = '';
    if (typeof window.togglePriceOptions === 'function') window.togglePriceOptions();
    if (typeof window.calculateRevenue === 'function') window.calculateRevenue();

    const appIconPreview = document.getElementById('appIconPreview');
    if (appIconPreview) {
        appIconPreview.innerHTML = '<svg class="w-8 h-8" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z"></path></svg>';
        appIconPreview.classList.add('border-dashed', 'text-gray-400', 'bg-gray-50');
        appIconPreview.classList.remove('border-blue-400', 'bg-white');
    }
    const appIconInput = document.getElementById('appIconInput');
    if (appIconInput) appIconInput.value = '';

    const devApkPreviewBox = document.getElementById('devApkPreviewBox');
    if (devApkPreviewBox) {
        devApkPreviewBox.classList.remove('border-blue-400', 'bg-blue-50');
        devApkPreviewBox.classList.add('border-gray-300', 'border-dashed');
        if (document.getElementById('devApkIcon')) document.getElementById('devApkIcon').innerText = '📦';
        if (document.getElementById('devApkText')) document.getElementById('devApkText').innerText = 'เลือกไฟล์เกม หรือ แอป';
        if (document.getElementById('devApkSubText')) document.getElementById('devApkSubText').innerText = 'รองรับไฟล์ขนาดใหญ่สูงสุด 100 GB';
    }
    const devApkInput = document.getElementById('devApkInput');
    if (devApkInput) devApkInput.value = '';

    const devScreenshotBox = document.getElementById('devScreenshotBox');
    if (devScreenshotBox) {
        devScreenshotBox.classList.remove('border-blue-400', 'bg-blue-50');
        devScreenshotBox.classList.add('border-gray-300', 'border-dashed');
        const textSpan = document.getElementById('devScreenshotText');
        if (textSpan) textSpan.innerText = 'สกรีนช็อต';
    }
    const devScreenshotInput = document.getElementById('devScreenshotInput');
    if (devScreenshotInput) devScreenshotInput.value = '';

    const devVideoBox = document.getElementById('devVideoBox');
    if (devVideoBox) {
        devVideoBox.classList.remove('border-blue-400', 'bg-blue-50');
        devVideoBox.classList.add('border-gray-300', 'border-dashed');
        const textSpan = document.getElementById('devVideoText');
        if (textSpan) textSpan.innerText = 'วิดีโอโปรโมท';
    }
    const devVideoInput = document.getElementById('devVideoInput');
    if (devVideoInput) devVideoInput.value = '';

    renderExistingScreenshots();

    const submitBtn = document.getElementById('btnSubmitApp');
    if (submitBtn) {
        submitBtn.innerHTML = `
            <svg class="w-6 h-6 mr-2" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z"></path></svg>
            ส่งตรวจสอบความปลอดภัย (Submit)
        `;
        submitBtn.onclick = typeof startShenallAIScan === 'function' ? startShenallAIScan : null;
    }
};

window.updateAppDetailsOnly = async function() {
    const apkInput = document.getElementById('devApkInput');

    // 🌟 หากมีการเลือกไฟล์ APK ใหม่ในขั้นตอนที่ 4 ให้เปลี่ยนไปใช้ Flow การสแกน AI แทนการเซฟปกติ
    if (apkInput && apkInput.files && apkInput.files.length > 0) {
        startShenallAIScan();
        return;
    }

    if (typeof showToast === 'function') showToast('กำลังบันทึกข้อมูลแก้ไข...');
    const btn = document.getElementById('btnSubmitApp');
    if (!btn) return;
    const originalText = btn.innerHTML;
    btn.innerHTML = 'กำลังบันทึก...';
    btn.disabled = true;

    const logoInput = document.getElementById('appIconInput');
    const screenshotInput = document.getElementById('devScreenshotInput');
    const videoInput = document.getElementById('devVideoInput');

    let logoUrl = null;
    let screenshotUrls = window.screenshotsToKeep ? [...window.screenshotsToKeep] : [];
    let videoUrl = null;

    try {
        if (logoInput && logoInput.files && logoInput.files.length > 0 && typeof uploadToR2 === 'function') {
            const optimizedIcon = await optimizeImageForUpload(logoInput.files[0], 512, 500 * 1024);
            logoUrl = await uploadToR2(optimizedIcon, null, 3, null);
        }
        if (screenshotInput && screenshotInput.files && screenshotInput.files.length > 0 && typeof uploadToR2 === 'function') {
            for (let i = 0; i < screenshotInput.files.length; i++) {
                const optimizedShot = await optimizeImageForUpload(screenshotInput.files[i], 1280, 600 * 1024);
                const url = await uploadToR2(optimizedShot, null, 3, null);
                if (url) screenshotUrls.push(url);
            }
        }
        if (videoInput && videoInput.files && videoInput.files.length > 0 && typeof uploadToR2 === 'function') {
            videoUrl = await uploadToR2(videoInput.files[0], null, 3, null);
        }

        const existingApp = window.developerApps ? window.developerApps.find(a => a.id === window.editingAppId) : null;
        let finalIapFee = existingApp ? existingApp.iapFeePercent : 0;
        const priceFree = document.getElementById('priceFree');
        const isFree = priceFree ? priceFree.checked : true;
        if (isFree) {
            const iapDeductionEl = document.querySelector('input[name="iapDeduction"]:checked');
            finalIapFee = iapDeductionEl ? parseInt(iapDeductionEl.value) : 0;
        } else {
            finalIapFee = 15;
        }

        if (typeof saveAppToFirestore === 'function') {
            const success = await saveAppToFirestore(logoUrl, screenshotUrls, videoUrl, null, null, finalIapFee);

            if (success) {
                document.getElementById('console-state-step4').classList.add('hidden');
                document.getElementById('console-state-dashboard').classList.remove('hidden');

                const userStr = localStorage.getItem('shenall_user');
                if (userStr && typeof loadDeveloperApps === 'function') {
                    loadDeveloperApps(JSON.parse(userStr).email);
                }
                window.resetAppForm();
                if (typeof showToast === 'function') showToast('แก้ไขข้อมูลแอปสำเร็จ!');
                window.scrollTo({ top: 0, behavior: 'smooth' });
            } else {
                if (typeof showToast === 'function') showToast('❌ เกิดข้อผิดพลาดในการบันทึกข้อมูลแก้ไข');
            }
        } else {
            if (typeof showToast === 'function') showToast('❌ ไม่พบฟังก์ชันบันทึกข้อมูล (saveAppToFirestore)');
        }
    } catch (e) {
        console.error(e);
        if (typeof showToast === 'function') showToast('เกิดข้อผิดพลาด: ' + e.message);
    } finally {
        btn.innerHTML = originalText;
        btn.disabled = false;
    }
};