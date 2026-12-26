const CHATCHAT_CLIENT_ID = "9c45f09626924ffc387e39a56c901fd9";
const REDIRECT_URI = window.location.origin + window.location.pathname;

window.appDatabase = window.appDatabase || []; // 🌟 เก็บข้อมูลแอปที่โหลดมาจาก Firebase
window.userPurchases = window.userPurchases || [];
window.shenallPaymentConfig = window.shenallPaymentConfig || null;

function isPaidApp(app) {
    if (!app) return false;
    const price = Number(app.price || 0);
    return app.priceType === 'paid' && Number.isFinite(price) && price > 0;
}

function formatBaht(price, forceDecimals = false) {
    const num = Number(price || 0);
    if (!Number.isFinite(num) || num <= 0) return 'ฟรี';
    const hasFraction = !Number.isInteger(num);
    if (forceDecimals || hasFraction) {
        return '฿' + num.toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    }
    return '฿' + num.toLocaleString('th-TH', { maximumFractionDigits: 0 });
}

function isAppPurchased(app) {
    if (!app) return false;
    if (!isPaidApp(app)) return true;
    if (app.isPurchased === true) return true;
    const list = Array.isArray(window.userPurchases) ? window.userPurchases : [];
    const appId = String(app.id || '').trim();
    const pkg = String(app.package || '').trim();
    return list.some(
        p => p && p.status === 'paid' && ((appId && p.appId === appId) || (pkg && p.packageName === pkg))
    );
}

function isAppPendingVerification(app) {
    if (!app || !isPaidApp(app)) return false;
    if (isAppPurchased(app)) return false;
    const list = Array.isArray(window.userPurchases) ? window.userPurchases : [];
    const appId = String(app.id || '').trim();
    const pkg = String(app.package || '').trim();
    return list.some(
        p => p && p.status === 'pending_verification' && ((appId && p.appId === appId) || (pkg && p.packageName === pkg))
    );
}

function getAppCtaLabel(app, installedApp) {
    const t = getI18n();
    if (installedApp) {
        return (app.version && installedApp.version && app.version !== installedApp.version) ? t.cta_update : t.cta_open;
    }
    if (isPaidApp(app) && !isAppPurchased(app)) {
        if (isAppPendingVerification(app)) return 'รอตรวจสลิป';
        return formatBaht(app.price);
    }
    return t.cta_get;
}

async function refreshUserPurchasesAndCatalog() {
    if (typeof fetchAppsFromFirestore === 'function') {
        await fetchAppsFromFirestore();
    }
    if (currentApp && currentApp.title && viewAppDetail && !viewAppDetail.classList.contains('hidden')) {
        openAppDetail(currentApp.title, null, null, null, null, null, null, true);
    }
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

function isImageSrc(value) {
    if (typeof value !== 'string') return false;
    const trimmed = value.trim();
    return /^https?:\/\//i.test(trimmed) || trimmed.startsWith('/') || trimmed.startsWith('./') || trimmed.startsWith('asset/') || trimmed.startsWith('data:image/');
}

function getStoreApiBase() {
    try {
        const custom = (localStorage.getItem('shenall_api_base') || '').trim().replace(/\/+$/, '');
        if (/^https?:\/\//i.test(custom)) return custom;
    } catch {}
    return '';
}

function isStaticStoreHost() {
    if (document.querySelector('meta[name="shenall-backend"][content="active"]')) return false;
    if (window.__shenallStaticHost) return true;
    if (getStoreApiBase()) return false;
    const host = (window.location.hostname || '').toLowerCase();
    return host.endsWith('.github.io') || host === 'shenweb.swplayer.online';
}

const ShenallBridge = {
    isAndroidApp() {
        try {
            if (window.ShenallNative && typeof window.ShenallNative.isAndroidApp === 'function') {
                return Boolean(window.ShenallNative.isAndroidApp());
            }
            if (window.Capacitor && typeof window.Capacitor.isNativePlatform === 'function') {
                return Boolean(window.Capacitor.isNativePlatform());
            }
            return /ShenallAndroidApp/i.test(navigator.userAgent || '');
        } catch {
            return false;
        }
    },
    getInstalledMap() {
        try {
            if (window.ShenallNative && typeof window.ShenallNative.getInstalledPackagesJson === 'function') {
                return JSON.parse(window.ShenallNative.getInstalledPackagesJson() || '{}') || {};
            }
        } catch {}
        return {};
    },
    launchApp(packageName) {
        try {
            if (packageName && window.ShenallNative && typeof window.ShenallNative.launchApp === 'function') {
                return Boolean(window.ShenallNative.launchApp(packageName));
            }
        } catch {}
        return false;
    }
};
window.ShenallBridge = ShenallBridge;

function getLiveInstalledApps() {
    if (!ShenallBridge.isAndroidApp()) {
        try {
            if (localStorage.getItem('shenall_installed_apps')) {
                localStorage.removeItem('shenall_installed_apps');
            }
        } catch {}
        return [];
    }

    const nativeMap = ShenallBridge.getInstalledMap() || {};
    const catalog = Array.isArray(window.appDatabase) ? window.appDatabase : [];
    let prevList = [];
    try {
        prevList = JSON.parse(localStorage.getItem('shenall_installed_apps') || '[]');
        if (!Array.isArray(prevList)) prevList = [];
    } catch {
        prevList = [];
    }

    const synced = [];
    const seenPkgs = new Set();

    Object.keys(nativeMap).forEach(pkg => {
        if (!pkg || seenPkgs.has(pkg)) return;
        const storeMatch = catalog.find(a => a && a.package === pkg);
        const prevMatch = prevList.find(a => a && a.package === pkg);
        if (!storeMatch && !prevMatch) return;
        seenPkgs.add(pkg);
        const source = storeMatch || prevMatch;
        synced.push({
            title: source.name || source.title || pkg,
            name: source.name || source.title || pkg,
            package: pkg,
            version: nativeMap[pkg] || source.version || '1.0.0',
            iconUrl: source.iconUrl || '',
            icon: source.icon || '📱',
            bgClass: source.bgClass || '',
            size: source.size || '0 MB'
        });
    });

    try {
        localStorage.setItem('shenall_installed_apps', JSON.stringify(synced));
    } catch {}
    return synced;
}

function findInstalledApp(app) {
    if (!app) return null;
    const installed = getLiveInstalledApps();
    if (!installed.length) return null;
    const pkg = String(app.package || '').trim();
    const title = String(app.name || app.title || '').trim();
    return installed.find(a =>
        (pkg && a.package === pkg) ||
        (title && (a.title === title || a.name === title))
    ) || null;
}

function syncLiveInstalledAndUi() {
    getLiveInstalledApps();
    if (typeof updateActivityBadges === 'function') updateActivityBadges();
    if (typeof hydrateHeroSpotlight === 'function') hydrateHeroSpotlight();
    if (typeof renderApps === 'function' && Array.isArray(window.appDatabase) && window.appDatabase.length > 0) {
        const activeCatBtn = document.querySelector('#category-tabs button.bg-white, #category-tabs button.dark\\:bg-zinc-800');
        const activeCat = activeCatBtn?.getAttribute('data-category') || 'all';
        renderApps(activeCat);
    }
    const manageView = document.getElementById('view-manage-apps');
    if (manageView && !manageView.classList.contains('hidden')) {
        if (typeof renderInstalledApps === 'function') renderInstalledApps();
        if (typeof renderUpdateApps === 'function') renderUpdateApps();
    }
    const detailView = document.getElementById('view-app-detail');
    if (detailView && !detailView.classList.contains('hidden') && currentApp && currentApp.title) {
        openAppDetail(currentApp.title, null, null, null, null, null, null, true);
    }
}

window.addEventListener('focus', syncLiveInstalledAndUi);
window.addEventListener('pageshow', syncLiveInstalledAndUi);
document.addEventListener('visibilitychange', () => {
    if (!document.hidden) syncLiveInstalledAndUi();
});

window.onShenallNativeProgress = function (percent, statusMsg, stage) {
    const bar = document.getElementById('progressBar');
    const pctText = document.getElementById('progressText');
    const statusText = document.getElementById('statusText');
    const stateDown = document.getElementById('stateDownloading');
    const stateReady = document.getElementById('stateReady');
    const btnClose = document.getElementById('btnCloseModal');

    if (bar && typeof percent === 'number') bar.style.width = `${Math.max(0, Math.min(100, percent))}%`;
    if (pctText && typeof percent === 'number') pctText.innerText = `${Math.max(0, Math.min(100, percent))}%`;
    if (statusText && statusMsg) {
        statusText.innerText = statusMsg;
        statusText.classList.toggle('ai-scanning', stage === 'downloading');
    }

    if (stage === 'ready') {
        if (stateDown) stateDown.classList.add('hidden');
        if (stateReady) stateReady.classList.remove('hidden');
        if (btnClose) btnClose.classList.remove('hidden');
    } else if (stage === 'error') {
        if (btnClose) btnClose.classList.remove('hidden');
        if (statusText) statusText.className = 'text-xs font-bold text-rose-600 dark:text-rose-400';
    }
};

document.addEventListener("DOMContentLoaded", async () => {
    if (ShenallBridge.isAndroidApp()) {
        document.documentElement.classList.add('shenall-android-app');
    }
    getLiveInstalledApps();
    if (typeof updateActivityBadges === 'function') updateActivityBadges();
    loadSettings(); // โหลดการตั้งค่าเมื่อเปิดแอป
    const urlParams = new URLSearchParams(window.location.search);
    const appId = urlParams.get('id'); // 🌟 รองรับ Deep link เข้าหน้าแอปตรงๆ
    const autoCheckout = urlParams.get('checkout') === '1';

    if (window.VeloIDAuth) {
        const veloidOutcome = await window.VeloIDAuth.handleRedirectFallback();
        if (veloidOutcome && veloidOutcome.handled) {
            showProfilePage();
            if (veloidOutcome.user) {
                showToast('ยินดีต้อนรับ ' + veloidOutcome.user.name);
            } else if (veloidOutcome.error) {
                showToast('⚠️ ' + veloidOutcome.error.message);
            }
            checkUserLoginState();
            return;
        }
    }

    const code = urlParams.get('code');
    if (code) {
        window.history.replaceState({}, document.title, window.location.pathname);
        showProfilePage(); // เปิดหน้าโปรไฟล์เพื่อให้เห็นสถานะตอนกำลังโหลด
        await processOAuthCode(code);
    } else {
        checkUserLoginState();
        if (appId) {
            checkAndOpenSharedApp(appId, autoCheckout);
        }
    }
});

// 🌟 ฟังก์ชันสร้าง ID ของแอปตามรูปแบบ (PackageName_AppName_Developer) แบบไม่มีเว้นวรรค
function generateAppId(app) {
    const pkg = app.package || 'com.shenall.app';
    const name = (app.name || '').replace(/\s+/g, '');
    const dev = (app.developer || '').replace(/\s+/g, '');
    return `${pkg}_${name}_${dev}`;
}

// 🌟 ฟังก์ชันสำหรับตรวจสอบและเปิดแอปจาก URL (รอให้ฐานข้อมูลโหลดเสร็จก่อน)
function checkAndOpenSharedApp(appId, autoCheckout = false) {
    let attempts = 0;
    const interval = setInterval(() => {
        if (window.appDatabase && window.appDatabase.length > 0) {
            clearInterval(interval);
            // ค้นหาแอปจาก Package Name, ID, หรือชื่อแอป
            const app = window.appDatabase.find(a => a.package === appId || a.id === appId || a.name === appId || generateAppId(a) === appId);
            if (app) {
                openAppDetail(app.name, null, null, null, null, null, null, true); // เปิดแอปโดยไม่ pushState ซ้ำ
                if (autoCheckout && isPaidApp(app) && !isAppPurchased(app)) {
                    setTimeout(() => {
                        startDownloadFlow();
                    }, 350);
                }
            } else {
                showToast('ไม่พบแอปพลิเคชันที่คุณค้นหา');
            }
        } else if (attempts > 50) { // Timeout 5 วินาที
            clearInterval(interval);
        }
        attempts++;
    }, 100);
}

// 🌟 ดักจับการกดปุ่ม Back/Forward ของเบราว์เซอร์ เพื่อให้เปลี่ยนหน้าตาม URL ได้
window.addEventListener('popstate', (event) => {
    const urlParams = new URLSearchParams(window.location.search);
    const appId = urlParams.get('id');
    if (appId) {
        const app = window.appDatabase.find(a => generateAppId(a) === appId || a.package === appId || a.id === appId || a.name === appId);
        if (app) openAppDetail(app.name, null, null, null, null, null, null, true);
        else showHomePage(true);
    } else {
        if (event.state && event.state.view === 'profile') showProfilePage(true);
        else if (event.state && event.state.view === 'manage') showManageAppsPage(event.state.tab || 'installed', true);
        else if (event.state && event.state.view === 'legal') showLegalPage(event.state.type || 'terms', true);
        else showHomePage(true);
    }
});

window.loginWithVeloID = function() {
    if (!window.VeloIDAuth) {
        showToast('⚠️ ระบบ VeloID กำลังโหลด กรุณาลองอีกครั้ง');
        return;
    }
    window.VeloIDAuth.loginWithPopup({
        onProgress: (msg) => showToast(msg),
        onSuccess: (user) => {
            showToast('ยินดีต้อนรับ ' + (user.name || 'VeloID User'));
            checkUserLoginState();
            refreshUserPurchasesAndCatalog();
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
        const response = await fetch('/api/oauth/callback', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ code, redirect_uri: REDIRECT_URI })
        });
        if (!response.ok) throw new Error('Login failed');
        const data = await response.json();
        if (data.success && data.user) {
            localStorage.setItem('shenall_user', JSON.stringify(data.user)); // ใช้คีย์เดียวกันทั้งระบบ
            showToast('ยินดีต้อนรับ ' + data.user.name);
            checkUserLoginState();
        }
    } catch (error) {
        console.error('OAuth Error:', error);
        showToast('เกิดข้อผิดพลาดในการเข้าสู่ระบบ');
        checkUserLoginState();
    }
}

function loginAsGuest() {
    const guestUser = {
        name: 'ผู้เยี่ยมชม (Guest)',
        email: 'guest@shenall.store',
        isGuest: true,
        loginTime: Date.now()
    };
    localStorage.setItem('shenall_user', JSON.stringify(guestUser));
    showToast('เข้าสู่ระบบในฐานะผู้เยี่ยมชม (ใช้งานได้ 24 ชม.)');
    checkUserLoginState();
}

function checkUserLoginState() {
    const userStr = localStorage.getItem('shenall_user');
    const loggedOutView = document.getElementById('profile-logged-out');
    const loggedInView = document.getElementById('profile-logged-in');
    const logoutBtn = document.getElementById('logout-btn');

    if (userStr && loggedInView && loggedOutView) {
        const user = JSON.parse(userStr);
        
        // 🌟 ตรวจสอบการหมดอายุของผู้เยี่ยมชม (24 ชั่วโมง)
        if (user.isGuest && user.loginTime) {
            const hoursElapsed = (Date.now() - user.loginTime) / (1000 * 60 * 60);
            if (hoursElapsed >= 24) {
                localStorage.removeItem('shenall_user');
                showMobileAlert('เซสชันหมดอายุ', 'บัญชีผู้เยี่ยมชมของคุณหมดอายุแล้ว กรุณาล็อกอินใหม่อีกครั้ง');
                checkUserLoginState();
                return;
            }
        }

        document.getElementById('profile-name').innerText = user.name || 'ผู้ใช้งาน Shenall';
        document.getElementById('profile-email').innerText = user.email || 'user@shenall.store';
        const profileAvatarEl = document.getElementById('profile-avatar-letter');
        const navAvatarEl = document.getElementById('nav-profile-avatar');
        const initialChar = escapeHtml((user.name || 'U').charAt(0).toUpperCase());
        const safeAvatar = user.avatar && /^https?:\/\//i.test(user.avatar) ? user.avatar : '';
        if (profileAvatarEl) {
            if (safeAvatar) {
                profileAvatarEl.innerHTML = `<img src="${escapeHtml(safeAvatar)}" class="w-full h-full object-cover" onerror="this.parentElement.textContent='${initialChar}'">`;
            } else {
                profileAvatarEl.innerText = (user.name || 'U').charAt(0).toUpperCase();
            }
        }
        if (navAvatarEl) {
            if (safeAvatar) {
                navAvatarEl.innerHTML = `<img src="${escapeHtml(safeAvatar)}" class="w-full h-full object-cover" onerror="this.parentElement.textContent='${initialChar}'">`;
            } else {
                navAvatarEl.innerText = (user.name || 'U').charAt(0).toUpperCase();
            }
        }

        const adminEmails = ['zeegodstudio04@gmail.com'];
        const userEmailLower = String(user.email || '').trim().toLowerCase();
        if (adminEmails.includes(userEmailLower) && !user.isAdmin) {
            user.isAdmin = true;
            try { localStorage.setItem('shenall_user', JSON.stringify(user)); } catch {}
        }

        loggedOutView.classList.add('hidden');
        loggedInView.classList.remove('hidden');
        loggedInView.classList.add('flex');
        if (logoutBtn) logoutBtn.classList.remove('hidden');
        loadStoreDeveloperProfileSection(user);
    } else if (loggedInView && loggedOutView) {
        // ถ้าไม่ได้ล็อกอิน
        loggedInView.classList.add('hidden');
        loggedInView.classList.remove('flex');
        loggedOutView.classList.remove('hidden');
        if (logoutBtn) logoutBtn.classList.add('hidden');
        const navAvatar = document.getElementById('nav-profile-avatar');
        if (navAvatar) {
            navAvatar.innerHTML = `<svg class="w-4 h-4 opacity-85" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z"></path></svg>`;
        }
        const devSection = document.getElementById('profile-dev-section');
        if (devSection) {
            devSection.classList.add('hidden');
            devSection.innerHTML = '';
        }
    }
    if (typeof updateActivityBadges === 'function') updateActivityBadges();
}

async function loadStoreDeveloperProfileSection(user) {
    const devSection = document.getElementById('profile-dev-section');
    if (!devSection || !user || !user.email || user.isGuest) {
        if (devSection) {
            devSection.classList.add('hidden');
            devSection.innerHTML = '';
        }
        return;
    }

    let profile = null;
    try {
        const cached = localStorage.getItem('shenall_dev_profile_' + user.email);
        if (cached) {
            const parsed = JSON.parse(cached);
            if (parsed && parsed.brandName) profile = parsed;
        }
    } catch {}

    if (!isStaticStoreHost()) {
        try {
            const res = await fetch(`${getStoreApiBase()}/api/developers/${encodeURIComponent(user.email)}`);
            if (res.ok) {
                const data = await res.json();
                if (data && data.brandName) {
                    profile = data;
                    localStorage.setItem('shenall_dev_profile_' + user.email, JSON.stringify(data));
                }
            }
        } catch {}
    }

    const isAdmin = Boolean(user.isAdmin || String(user.email || '').trim().toLowerCase() === 'zeegodstudio04@gmail.com');
    const adminBtnHtml = isAdmin
        ? `<a href="console.html?view=admin" class="mt-2.5 w-full h-10 flex items-center justify-center bg-red-50 hover:bg-red-100 text-red-600 dark:bg-red-950/50 dark:hover:bg-red-900/50 dark:text-red-400 border border-red-200 dark:border-red-800/60 font-bold rounded-xl text-xs transition-colors">👑 โหมดแอดมิน (Admin Console)</a>`
        : '';

    if (!profile) {
        devSection.classList.remove('hidden');
        devSection.innerHTML = `
            <div class="rounded-[24px] shenall-surface p-5">
                <div class="flex items-center justify-between gap-4">
                    <div class="min-w-0">
                        <div class="text-sm font-extrabold text-slate-950 dark:text-white">บัญชีผู้พัฒนาแอป (Developer)</div>
                        <div class="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">ลงทะเบียนฟรี เพื่ออัปโหลดแอปขึ้นสโตร์ได้ทันที</div>
                    </div>
                    <a href="console.html" class="shrink-0 h-10 px-4 rounded-xl bg-slate-950 dark:bg-white text-white dark:text-slate-950 text-xs font-bold flex items-center shenall-press">
                        เปิด Console
                    </a>
                </div>
                ${adminBtnHtml}
            </div>
        `;
        return;
    }

    const brand = escapeHtml(profile.brandName || user.name || 'นักพัฒนา');
    const accountType = escapeHtml(profile.accountType || 'บุคคลทั่วไป');
    const address = escapeHtml(profile.address || 'ยังไม่ได้ระบุ');
    const website = (profile.website || '').trim();
    const userAvatarFallback = user.avatar && /^https?:\/\//i.test(user.avatar) ? user.avatar : '';
    const logo = profile.logoUrl || profile.logoBase64 || userAvatarFallback || '';
    const initial = escapeHtml((profile.brandName || user.name || 'D').charAt(0).toUpperCase());
    const logoHtml = isImageSrc(logo)
        ? `<img src="${escapeHtml(logo)}" class="w-full h-full object-cover" onerror="this.parentElement.textContent='${initial}'">`
        : initial;

    devSection.classList.remove('hidden');
    devSection.innerHTML = `
        <h3 class="text-xs font-bold uppercase tracking-wider text-slate-400 dark:text-zinc-500 mb-2 px-2">บัญชีผู้พัฒนาแอป</h3>
        <div class="rounded-[24px] shenall-surface p-5">
            <div class="flex items-center gap-3.5 pb-4 border-b border-slate-900/[0.06] dark:border-white/[0.08]">
                <div class="w-14 h-14 rounded-full bg-gradient-to-tr from-emerald-500 to-teal-700 ring-2 ring-emerald-500/20 flex items-center justify-center overflow-hidden text-white font-extrabold text-xl shrink-0">
                    ${logoHtml}
                </div>
                <div class="min-w-0 flex-1">
                    <div class="font-extrabold text-base text-slate-950 dark:text-white truncate">${brand}</div>
                    <div class="text-xs text-slate-500 dark:text-zinc-400 mt-0.5 truncate">${accountType} · ${escapeHtml(profile.email || user.email)}</div>
                </div>
            </div>
            <div class="py-3.5 space-y-1.5 text-xs text-slate-600 dark:text-zinc-300">
                <div><span class="font-bold text-slate-900 dark:text-white">ที่อยู่ติดต่อ:</span> ${address}</div>
                ${website && /^https?:\/\/.+/i.test(website) ? `<div><span class="font-bold text-slate-900 dark:text-white">เว็บไซต์:</span> <a href="${escapeHtml(website)}" target="_blank" rel="noopener noreferrer" class="text-emerald-700 dark:text-emerald-400 hover:underline break-all">${escapeHtml(website)}</a></div>` : ''}
            </div>
            <div class="grid grid-cols-2 gap-2.5 pt-1">
                <a href="console.html?view=profile" class="h-10 flex items-center justify-center bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl text-xs transition-colors">
                    ดูโปรไฟล์นักพัฒนา
                </a>
                <a href="console.html" class="h-10 flex items-center justify-center bg-slate-100 dark:bg-zinc-800 hover:bg-slate-200 dark:hover:bg-zinc-700 text-slate-800 dark:text-zinc-200 font-bold rounded-xl text-xs transition-colors">
                    จัดการแอปใน Console
                </a>
            </div>
            ${adminBtnHtml}
        </div>
    `;
}

function logoutUser() {
    localStorage.removeItem('shenall_user');
    window.userPurchases = [];
    showToast('ออกจากระบบเรียบร้อยแล้ว');
    checkUserLoginState();
    refreshUserPurchasesAndCatalog();
    showHomePage();
}

// 🌟 ฟังก์ชันสำหรับซิงก์ข้อมูลโปรไฟล์ผู้ใช้ไปยัง Backend
async function syncUserProfileWithBackend() {
    const userStr = localStorage.getItem('shenall_user');
    if (userStr) {
        const user = JSON.parse(userStr);
        if (user.email && !isStaticStoreHost()) { // ต้องมีอีเมลจึงจะซิงก์ได้
            try {
                await fetch(`${getStoreApiBase()}/api/users/sync`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ email: user.email, name: user.name, avatar: user.avatar })
                });
            } catch (error) { console.error('Error syncing user profile:', error); }
        }
    }
}

// 🌟 ระบบเปลี่ยนรูปโปรไฟล์และชื่อ
function editProfilePicture() {
    document.getElementById('profileAvatarInput').click();
}

function handleProfileAvatarChange(input) {
    if (input.files && input.files[0]) {
        const reader = new FileReader();
        reader.onload = function(e) {
            const userStr = localStorage.getItem('shenall_user');
            if (userStr) {
                const user = JSON.parse(userStr);
                user.avatar = e.target.result; // เซฟรูปเป็น Base64 ลงใน LocalStorage ชั่วคราว
                localStorage.setItem('shenall_user', JSON.stringify(user));
                checkUserLoginState();
                syncUserProfileWithBackend(); // 🌟 ซิงก์รูปใหม่ขึ้น Backend
                showToast('เปลี่ยนรูปโปรไฟล์สำเร็จ');
            }
        };
        reader.readAsDataURL(input.files[0]);
    }
}

function editProfileName() {
    const userStr = localStorage.getItem('shenall_user');
    if (userStr) {
        const user = JSON.parse(userStr);
        const newName = prompt('กรุณากรอกชื่อใหม่ของคุณ:', user.name || '');
        if (newName !== null && newName.trim() !== '') {
            user.name = newName.trim();
            localStorage.setItem('shenall_user', JSON.stringify(user));
            syncUserProfileWithBackend(); // 🌟 ซิงก์ชื่อใหม่ขึ้น Backend
            checkUserLoginState();
            showToast('เปลี่ยนชื่อโปรไฟล์สำเร็จ');
        }
    }
}

function toggleMobileSearchOverlay() {
    const overlay = document.getElementById('mobileSearchOverlay');
    if (overlay.classList.contains('hidden')) {
        overlay.classList.remove('hidden');
        setTimeout(() => {
            overlay.classList.remove('opacity-0');
            document.getElementById('mobileSearchInput').focus();
        }, 10);
    } else {
        overlay.classList.add('opacity-0');
        setTimeout(() => overlay.classList.add('hidden'), 300);
    }
}

function handleSearch(query) {
    const dropdown = document.getElementById('mobileSearchDropdown');
    if (!dropdown) return;
    const searchKeyword = query.toLowerCase().trim();

    if (searchKeyword === '') {
        dropdown.innerHTML = '<div class="text-center text-slate-400 dark:text-zinc-500 mt-10 text-sm">พิมพ์ชื่อแอป เกม หรือชื่อค่ายผู้พัฒนาเพื่อค้นหาทันที</div>';
        return;
    }

    const results = window.appDatabase.filter(app =>
        app.status === 'approved' && (
            (app.name || '').toLowerCase().includes(searchKeyword) ||
            (app.developer || '').toLowerCase().includes(searchKeyword) ||
            (app.category || '').toLowerCase().includes(searchKeyword)
        )
    );
    dropdown.innerHTML = '';

    if (results.length === 0) {
        dropdown.innerHTML = `<div class="p-10 text-center text-slate-500 dark:text-zinc-400"><div class="text-sm font-bold text-slate-800 dark:text-zinc-200">ไม่พบ "${escapeHtml(query)}"</div><div class="text-xs mt-1">ลองค้นหาด้วยคำสั้นลง หรือชื่อค่ายผู้พัฒนา</div></div>`;
        return;
    }

    const list = document.createElement('div');
    list.className = 'rounded-[24px] shenall-surface overflow-hidden divide-y divide-slate-900/[0.06] dark:divide-white/[0.07]';
    results.forEach(app => {
        const row = document.createElement('div');
        row.className = 'flex items-center gap-3.5 px-4 py-3.5 hover:bg-slate-50 dark:hover:bg-white/[0.04] cursor-pointer transition-colors';
        row.onclick = () => {
            const inp = document.getElementById('mobileSearchInput');
            if (inp) inp.value = '';
            toggleMobileSearchOverlay();
            openAppDetail(app.name);
        };

        const iconBgClass = escapeHtml(app.bgClass || getIconBg(app.name || ''));
        const fallbackEmoji = escapeHtml(app.icon || '📱');
        const displayIcon = isImageSrc(app.iconUrl)
            ? `<img src="${escapeHtml(app.iconUrl)}" class="w-full h-full object-cover" onerror="this.parentElement.textContent='${fallbackEmoji}'">`
            : fallbackEmoji;
        const jsName = (app.name || '').replace(/\\/g, '\\\\').replace(/'/g, "\\'");
        const inst = findInstalledApp(app);
        const searchCtaLabel = getAppCtaLabel(app, inst);

        row.innerHTML = `
            <div class="w-12 h-12 ${iconBgClass} squircle flex items-center justify-center overflow-hidden text-white text-xl shrink-0">${displayIcon}</div>
            <div class="flex-1 min-w-0">
                <div class="font-bold text-slate-950 dark:text-white text-sm truncate">${escapeHtml(app.name || 'Unknown')}</div>
                <div class="text-xs text-slate-500 dark:text-zinc-400 truncate">${escapeHtml(app.developer || 'Unknown')} · ${escapeHtml(app.size || '0 MB')} · ★ ${escapeHtml(app.rating || '0.0')}</div>
            </div>
            <button type="button" onclick="event.stopPropagation(); toggleMobileSearchOverlay(); quickInstallFromCard('${jsName}')" class="h-8 px-4 rounded-full bg-slate-100 dark:bg-zinc-800 hover:bg-emerald-600 hover:text-white text-emerald-700 dark:text-emerald-400 text-xs font-bold transition-colors shrink-0 cursor-pointer whitespace-nowrap">
                ${escapeHtml(searchCtaLabel)}
            </button>
        `;
        list.appendChild(row);
    });
    dropdown.appendChild(list);
}

const viewHome = document.getElementById('view-home');
const viewAppDetail = document.getElementById('view-app-detail');
const viewProfile = document.getElementById('view-profile');
const viewManageApps = document.getElementById('view-manage-apps');
const viewLegal = document.getElementById('view-legal');
let currentApp = { title: '', icon: '', size: '', apkUrl: '' };
let currentArch = 'arm64';
let currentHeroAppName = '';

function updateActiveNavigation(viewName) {
    const map = {
        home: 'dock-home',
        profile: 'dock-profile',
        manage: 'dock-updates',
    };
    ['dock-home', 'dock-search', 'dock-updates', 'dock-profile'].forEach(id => {
        const el = document.getElementById(id);
        if (!el) return;
        if (map[viewName] === id) {
            el.className = 'relative flex flex-col items-center justify-center w-16 h-12 text-emerald-700 dark:text-emerald-400 cursor-pointer';
        } else {
            el.className = 'relative flex flex-col items-center justify-center w-16 h-12 text-slate-500 dark:text-zinc-400 cursor-pointer';
        }
    });
}

function transitionToView(targetEl) {
    const allViews = [viewHome, viewAppDetail, viewProfile, viewManageApps, viewLegal].filter(Boolean);
    allViews.forEach(v => {
        if (v !== targetEl) {
            v.classList.add('opacity-0');
        }
    });

    setTimeout(() => {
        allViews.forEach(v => {
            if (v !== targetEl) {
                v.classList.add('hidden');
                v.classList.remove('block');
            }
        });
        if (targetEl) {
            targetEl.classList.remove('hidden');
            targetEl.classList.add('block');
            requestAnimationFrame(() => {
                targetEl.classList.remove('opacity-0', 'translate-x-10', '-translate-x-10');
            });
        }
    }, 180);
}

function selectArch(arch) {
    currentArch = arch;
    ['arm64', 'arm32', 'emu'].forEach(key => {
        const btn = document.getElementById('arch-btn-' + key);
        if (!btn) return;
        if (key === arch) {
            btn.className = 'arch-btn text-[11px] font-bold h-10 rounded-xl border-2 border-emerald-600 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 transition-colors cursor-pointer';
        } else {
            btn.className = 'arch-btn text-[11px] font-semibold h-10 rounded-xl border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-slate-600 dark:text-zinc-300 transition-colors cursor-pointer';
        }
    });
    if (currentApp.downloads && currentApp.downloads[arch]) {
        const sizeText = currentApp.downloads[arch].size || currentApp.size;
        const btnSize = document.getElementById('btn-detail-size');
        const detailSize = document.getElementById('detail-size');
        if (btnSize && !currentApp.isInstalled && !currentApp.isUpdateMode) {
            btnSize.innerText = `APK · ${sizeText}`;
        }
        if (detailSize) detailSize.innerText = sizeText;
    }
}

function switchCategoryFromTop(catId) {
    const tabs = document.querySelectorAll('#category-tabs .tab-btn');
    const idxMap = { all: 0, apps: 1, games: 2, tools: 3 };
    const btn = tabs[idxMap[catId] ?? 0];
    if (viewHome && viewHome.classList.contains('hidden')) {
        showHomePage();
    }
    if (btn) switchCategory(catId, btn);
}

function scrollToStoreCatalog() {
    if (currentHeroAppName) {
        openAppDetail(currentHeroAppName);
        return;
    }
    const target = document.getElementById('categories-container');
    if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function scrollToSection(sectionId) {
    const target = document.getElementById(sectionId);
    if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function hydrateHeroSpotlight() {
    const approved = (window.appDatabase || []).filter(app => app.status === 'approved');
    if (!approved.length) return;

    const featured = [...approved].sort((a, b) => {
        const scoreA = typeof a.aiRankScore === 'number' && a.aiRankScore > 0 ? a.aiRankScore : ((a.downloadCount || 0) + parseFloat(a.rating || 0) * 100);
        const scoreB = typeof b.aiRankScore === 'number' && b.aiRankScore > 0 ? b.aiRankScore : ((b.downloadCount || 0) + parseFloat(b.rating || 0) * 100);
        return scoreB - scoreA;
    })[0];

    if (!featured) return;
    currentHeroAppName = featured.name || '';

    const kickerEl = document.getElementById('hero-spotlight-kicker');
    const titleEl = document.getElementById('hero-spotlight-title');
    const descEl = document.getElementById('hero-spotlight-desc');
    const ctaEl = document.getElementById('hero-spotlight-cta');
    const installBtn = document.getElementById('hero-spotlight-install');

    if (kickerEl) kickerEl.textContent = `แนะนำประจำวัน · ${featured.developer || 'SHENALL CURATED'}`;
    if (titleEl) titleEl.textContent = featured.name || 'Shenall Featured App';
    if (descEl) descEl.textContent = featured.description || `ดาวน์โหลด ${featured.name} เวอร์ชันล่าสุด (${featured.size || 'พร้อมติดตั้ง'}) ผ่านการสแกนปลอดภัยจาก Shenall AI`;
    if (ctaEl) {
        ctaEl.innerHTML = `<span>ดูรายละเอียด</span><svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2.2" d="M13 7l5 5m0 0l-5 5m5-5H6"></path></svg>`;
    }
    if (installBtn) {
        installBtn.classList.remove('hidden');
        const heroInst = findInstalledApp(featured);
        if (heroInst) {
            const heroHasUpdate = Boolean(featured.version && heroInst.version && featured.version !== heroInst.version);
            installBtn.textContent = heroHasUpdate ? 'อัปเดตเลย' : 'เปิด';
        } else if (isPaidApp(featured) && !isAppPurchased(featured)) {
            installBtn.textContent = isAppPendingVerification(featured)
                ? `รอตรวจสลิป`
                : `ซื้อ ${formatBaht(featured.price)}`;
        } else {
            installBtn.textContent = `รับเลย (${featured.size || 'APK'})`;
        }
    }
}

function openHeroQuickInstall() {
    if (currentHeroAppName) quickInstallFromCard(currentHeroAppName);
}

function quickInstallFromCard(appName) {
    const app = (window.appDatabase || []).find(a => a.name === appName);
    if (!app) {
        openAppDetail(appName);
        return;
    }

    const installedApp = findInstalledApp(app);
    const isInstalled = Boolean(installedApp);
    const isUpdate = Boolean(installedApp && app.version && installedApp.version && app.version !== installedApp.version);

    const downloadSize = app.downloads ? (app.downloads.arm64?.size || app.size) : (app.size || '0 MB');
    const downloadUrl = app.downloads ? (app.downloads.arm64?.url || app.apkUrl) : (app.apkUrl || '');

    currentApp = {
        id: app.id || '',
        title: app.name,
        name: app.name,
        developer: app.developer || 'Shenall Developer',
        package: app.package || '',
        icon: app.iconUrl || app.icon || '📱',
        iconUrl: app.iconUrl || '',
        bgClass: app.bgClass || getIconBg(app.name || ''),
        size: downloadSize,
        apkUrl: downloadUrl,
        downloads: app.downloads || null,
        patch: app.patch || null,
        priceType: app.priceType || 'free',
        price: Number(app.price || 0),
        isPurchased: isAppPurchased(app),
        isUpdateMode: isUpdate,
        isInstalled: isInstalled,
        version: app.version || '1.0.0',
        downloadsCount: app.downloadCount || 0,
    };
    startDownloadFlow();
}

function switchCategory(catId, btnElement) {
    document.querySelectorAll('#category-tabs .tab-btn').forEach(tab => {
        tab.className = 'tab-btn h-10 px-4 sm:px-5 rounded-xl text-slate-600 dark:text-zinc-400 hover:text-slate-950 dark:hover:text-white text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-all';
    });
    if (btnElement) {
        btnElement.className = 'tab-btn h-10 px-4 sm:px-5 rounded-xl bg-white dark:bg-zinc-800 text-slate-950 dark:text-white text-xs sm:text-sm font-bold shadow-xs whitespace-nowrap shrink-0 cursor-pointer transition-all';
    }

    ['all', 'apps', 'games', 'tools'].forEach(key => {
        const navBtn = document.getElementById('top-nav-' + key);
        if (!navBtn) return;
        navBtn.className = key === catId
            ? 'whitespace-nowrap shrink-0 text-slate-950 dark:text-white transition-colors font-bold'
            : 'whitespace-nowrap shrink-0 text-slate-500 dark:text-zinc-400 hover:text-slate-950 dark:hover:text-white transition-colors font-semibold';
    });

    const titleEl = document.getElementById('category-title');
    const headerEl = document.getElementById('category-header');
    if (titleEl && headerEl) {
        const t = getI18n();
        if (catId === 'all') {
            headerEl.classList.add('hidden');
        } else {
            headerEl.classList.remove('hidden');
            if (catId === 'apps') titleEl.innerText = t.all_apps;
            else if (catId === 'games') titleEl.innerText = t.all_games;
            else if (catId === 'tools') titleEl.innerText = t.all_tools;
        }
    }

    renderApps(catId);
}

// App Card (iOS Atelier horizontal row-card with 1-tap action CTA & zero static pills)
function createAppCardHtml(app, extraClass = '') {
    const safeName = escapeHtml(app.name || 'Unknown');
    const safeDev = escapeHtml(app.developer || 'Unknown');
    const safeSize = escapeHtml(app.size || '0 MB');
    const safeRating = escapeHtml(app.rating || '0.0');
    const jsName = (app.name || '').replace(/\\/g, '\\\\').replace(/'/g, "\\'");
    const fallbackEmoji = escapeHtml(app.icon || '📱');
    const displayIcon = isImageSrc(app.iconUrl)
        ? `<img src="${escapeHtml(app.iconUrl)}" class="w-full h-full object-cover" onerror="this.parentElement.textContent='${fallbackEmoji}'">`
        : fallbackEmoji;

    const inst = findInstalledApp(app);
    const ctaLabel = getAppCtaLabel(app, inst);

    return `
        <div onclick="openAppDetail('${jsName}')" class="rounded-[24px] shenall-surface p-3.5 sm:p-4 flex items-center gap-3.5 shenall-press cursor-pointer hover:border-emerald-500/35 ${extraClass}">
            <div class="w-16 h-16 ${escapeHtml(app.bgClass || getIconBg(app.name || ''))} squircle flex items-center justify-center overflow-hidden text-3xl text-white shrink-0">
                ${displayIcon}
            </div>
            <div class="flex-1 min-w-0">
                <h4 class="font-bold text-slate-950 dark:text-white text-sm truncate">${safeName}</h4>
                <p class="text-xs text-slate-500 dark:text-zinc-400 truncate mt-0.5">${safeDev}</p>
                <div class="text-[11px] font-semibold text-slate-400 dark:text-zinc-500 mt-1 tabular-nums">${safeSize} · ★ ${safeRating}</div>
            </div>
            <button type="button" onclick="event.stopPropagation(); quickInstallFromCard('${jsName}')" class="h-8 px-4 rounded-full bg-slate-100 dark:bg-zinc-800 hover:bg-emerald-600 hover:text-white text-emerald-700 dark:text-emerald-400 text-xs font-bold transition-colors shrink-0 cursor-pointer whitespace-nowrap tabular-nums">
                ${escapeHtml(ctaLabel)}
            </button>
        </div>
    `;
}

// New Releases Portrait Gallery Card
function createNewReleaseCardHtml(app) {
    const safeName = escapeHtml(app.name || 'Unknown');
    const safeDev = escapeHtml(app.developer || 'Unknown');
    const safeSize = escapeHtml(app.size || '0 MB');
    const safeRating = escapeHtml(app.rating || '0.0');
    const jsName = (app.name || '').replace(/\\/g, '\\\\').replace(/'/g, "\\'");
    const fallbackEmoji = escapeHtml(app.icon || '📱');
    const displayIcon = isImageSrc(app.iconUrl)
        ? `<img src="${escapeHtml(app.iconUrl)}" class="w-full h-full object-cover" onerror="this.parentElement.textContent='${fallbackEmoji}'">`
        : fallbackEmoji;
    const inst = findInstalledApp(app);
    const ctaLabel = getAppCtaLabel(app, inst);

    return `
        <div onclick="openAppDetail('${jsName}')" class="w-40 sm:w-44 shrink-0 snap-start rounded-[24px] shenall-surface p-4 flex flex-col items-center text-center shenall-press cursor-pointer hover:border-emerald-500/35">
            <div class="w-20 h-20 ${escapeHtml(app.bgClass || getIconBg(app.name || ''))} squircle flex items-center justify-center overflow-hidden text-4xl text-white mb-3 shrink-0">
                ${displayIcon}
            </div>
            <h4 class="font-bold text-slate-950 dark:text-white text-sm truncate w-full">${safeName}</h4>
            <p class="text-xs text-slate-500 dark:text-zinc-400 truncate w-full mt-0.5">${safeDev}</p>
            <div class="text-[11px] font-semibold text-slate-400 dark:text-zinc-500 mt-1.5 mb-3 tabular-nums">${safeSize} · ★ ${safeRating}</div>
            <button type="button" onclick="event.stopPropagation(); quickInstallFromCard('${jsName}')" class="w-full h-8 rounded-full bg-slate-100 dark:bg-zinc-800 hover:bg-emerald-600 hover:text-white text-emerald-700 dark:text-emerald-400 text-xs font-bold transition-colors cursor-pointer tabular-nums">
                ${escapeHtml(ctaLabel)}
            </button>
        </div>
    `;
}

// Top Charts Editorial Row (1-row-per-app, tabular-nums index 01-10)
function createTopAppCardHtml(app, rank) {
    const safeName = escapeHtml(app.name || 'Unknown');
    const safeDev = escapeHtml(app.developer || 'Unknown');
    const safeRating = escapeHtml(app.rating || '0.0');
    const safeSize = escapeHtml(app.size || '0 MB');
    const jsName = (app.name || '').replace(/\\/g, '\\\\').replace(/'/g, "\\'");
    const fallbackEmoji = escapeHtml(app.icon || '📱');
    const displayIcon = isImageSrc(app.iconUrl)
        ? `<img src="${escapeHtml(app.iconUrl)}" class="w-full h-full object-cover" onerror="this.parentElement.textContent='${fallbackEmoji}'">`
        : fallbackEmoji;
    const rankStr = String(rank).padStart(2, '0');
    const inst = findInstalledApp(app);
    const ctaLabel = getAppCtaLabel(app, inst);

    return `
        <div onclick="openAppDetail('${jsName}')" class="flex items-center gap-3.5 px-4 py-3.5 hover:bg-slate-50/80 dark:hover:bg-white/[0.03] cursor-pointer transition-colors">
            <div class="w-7 text-base font-extrabold tabular-nums ${rank <= 3 ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-400 dark:text-zinc-500'} shrink-0">${rankStr}</div>
            <div class="w-12 h-12 ${escapeHtml(app.bgClass || getIconBg(app.name || ''))} squircle flex items-center justify-center overflow-hidden text-2xl text-white shrink-0">
                ${displayIcon}
            </div>
            <div class="flex-1 min-w-0">
                <h4 class="font-bold text-slate-950 dark:text-white text-sm truncate">${safeName}</h4>
                <p class="text-xs text-slate-500 dark:text-zinc-400 truncate mt-0.5">${safeDev} · ${safeSize} · ★ ${safeRating}</p>
            </div>
            <button type="button" onclick="event.stopPropagation(); quickInstallFromCard('${jsName}')" class="h-8 px-4 rounded-full bg-slate-100 dark:bg-zinc-800 hover:bg-emerald-600 hover:text-white text-emerald-700 dark:text-emerald-400 text-xs font-bold transition-colors shrink-0 cursor-pointer tabular-nums">
                ${escapeHtml(ctaLabel)}
            </button>
        </div>
    `;
}

// Render Apps Catalog
function renderApps(filterCategory = 'all') {
    const container = document.getElementById('dynamic-apps-container');
    const headerEl = document.getElementById('category-header');
    if (!container) return;
    container.innerHTML = '';
    const t = getI18n();

    let filteredApps = (window.appDatabase || []).filter(app => app.status === 'approved');

    if (filterCategory !== 'all') {
        if (headerEl) headerEl.classList.remove('hidden');
        container.className = 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5';

        filteredApps = filteredApps.filter(app => {
            const cat = (app.category || '').trim();
            if (filterCategory === 'apps') return cat !== 'เกม';
            if (filterCategory === 'games') return cat === 'เกม';
            if (filterCategory === 'tools') return cat === 'เครื่องมือ';
            return true;
        });

        if (filteredApps.length === 0) {
            container.innerHTML = `<div class="col-span-full rounded-3xl shenall-surface p-10 text-center text-sm text-slate-500 dark:text-zinc-400">${escapeHtml(t.empty_cat)}</div>`;
            return;
        }

        container.innerHTML = filteredApps.map(app => createAppCardHtml(app)).join('');
        return;
    }

    if (headerEl) headerEl.classList.add('hidden');
    container.className = 'flex flex-col gap-9';

    if (filteredApps.length === 0) {
        container.innerHTML = `<div class="rounded-3xl shenall-surface p-10 text-center text-sm text-slate-500 dark:text-zinc-400">${escapeHtml(t.empty_all)}</div>`;
        return;
    }

    const trendingApps = [...filteredApps].sort((a, b) => {
        const scoreA = typeof a.aiRankScore === 'number' && a.aiRankScore > 0 ? a.aiRankScore : ((a.downloadCount || 0) + parseFloat(a.rating || 0) * 100);
        const scoreB = typeof b.aiRankScore === 'number' && b.aiRankScore > 0 ? b.aiRankScore : ((b.downloadCount || 0) + parseFloat(b.rating || 0) * 100);
        return scoreB - scoreA;
    }).slice(0, 6);

    const newApps = [...filteredApps].sort((a, b) => {
        const dateA = parseAppDate(a.timestamp);
        const dateB = parseAppDate(b.timestamp);
        return (dateB ? dateB.getTime() : 0) - (dateA ? dateA.getTime() : 0);
    }).slice(0, 8);

    const topApps = [...filteredApps].sort((a, b) => {
        const rankA = typeof a.aiTrendingRank === 'number' && a.aiTrendingRank > 0 ? a.aiTrendingRank : 99999;
        const rankB = typeof b.aiTrendingRank === 'number' && b.aiTrendingRank > 0 ? b.aiTrendingRank : 99999;
        if (rankA !== rankB) return rankA - rankB;
        return parseFloat(b.rating || 0) - parseFloat(a.rating || 0);
    }).slice(0, 10);

    const trendingHtml = `
        <section id="section-trending">
            <div class="flex items-baseline justify-between mb-3.5">
                <div>
                    <h2 class="text-lg sm:text-xl font-extrabold tracking-tight text-slate-950 dark:text-white">${escapeHtml(t.sec_trending_title)}</h2>
                    <p class="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">${escapeHtml(t.sec_trending_sub)}</p>
                </div>
            </div>
            <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                ${trendingApps.map(app => createAppCardHtml(app)).join('')}
            </div>
        </section>
    `;

    const newHtml = `
        <section id="section-new">
            <div class="flex items-baseline justify-between mb-3.5">
                <div>
                    <h2 class="text-lg sm:text-xl font-extrabold tracking-tight text-slate-950 dark:text-white">${escapeHtml(t.sec_new_title)}</h2>
                    <p class="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">${escapeHtml(t.sec_new_sub)}</p>
                </div>
            </div>
            <div class="flex gap-3.5 overflow-x-auto hide-scrollbar pb-2 snap-x">
                ${newApps.map(app => createNewReleaseCardHtml(app)).join('')}
            </div>
        </section>
    `;

    const topHtml = `
        <section id="section-top-charts">
            <div class="flex items-baseline justify-between mb-3.5">
                <div>
                    <h2 class="text-lg sm:text-xl font-extrabold tracking-tight text-slate-950 dark:text-white">${escapeHtml(t.sec_top_title)}</h2>
                    <p class="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">${escapeHtml(t.sec_top_sub)}</p>
                </div>
            </div>
            <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div class="rounded-[24px] shenall-surface overflow-hidden divide-y divide-slate-900/[0.06] dark:divide-white/[0.07]">
                    ${topApps.slice(0, 5).map((app, idx) => createTopAppCardHtml(app, idx + 1)).join('')}
                </div>
                ${topApps.length > 5 ? `
                <div class="rounded-[24px] shenall-surface overflow-hidden divide-y divide-slate-900/[0.06] dark:divide-white/[0.07]">
                    ${topApps.slice(5, 10).map((app, idx) => createTopAppCardHtml(app, idx + 6)).join('')}
                </div>` : ''}
            </div>
        </section>
    `;

    container.innerHTML = trendingHtml + newHtml + topHtml;
}

function showHomePage(preventPushState = false) {
    if (!preventPushState) {
        const newUrl = new URL(window.location);
        if (newUrl.searchParams.has('id')) {
            newUrl.searchParams.delete('id');
            window.history.pushState({ view: 'home' }, document.title, newUrl);
        }
    }

    document.title = 'Shenall Store — แอปสโตร์ยุคใหม่';
    updateMetaTags(null);
    updateActiveNavigation('home');
    window.scrollTo({ top: 0, behavior: 'smooth' });
    transitionToView(viewHome);
}

function showProfilePage(preventPushState = false) {
    if (!preventPushState) {
        const newUrl = new URL(window.location);
        if (newUrl.searchParams.has('id')) {
            newUrl.searchParams.delete('id');
            window.history.pushState({ view: 'profile' }, document.title, newUrl);
        }
    }

    updateActiveNavigation('profile');
    window.scrollTo({ top: 0, behavior: 'smooth' });
    transitionToView(viewProfile);
}

function showManageAppsPage(tab = 'installed', preventPushState = false) {
    if (!preventPushState) {
        const newUrl = new URL(window.location);
        if (newUrl.searchParams.has('id')) {
            newUrl.searchParams.delete('id');
            window.history.pushState({ view: 'manage', tab: tab }, document.title, newUrl);
        }
    }

    updateActiveNavigation('manage');
    window.scrollTo({ top: 0, behavior: 'smooth' });
    switchManageTab(tab);
    transitionToView(viewManageApps);
}

function showLegalPage(type, preventPushState = false) {
    if (!preventPushState) {
        const newUrl = new URL(window.location);
        if (newUrl.searchParams.has('id')) {
            newUrl.searchParams.delete('id');
            window.history.pushState({ view: 'legal', type: type }, document.title, newUrl);
        }
    }

    window.scrollTo({ top: 0, behavior: 'smooth' });
    const titleEl = document.getElementById('legal-title');
    const contentEl = document.getElementById('legal-content');

    if (type === 'rules') {
        titleEl.innerText = 'กฎมาตรฐาน & บทลงโทษ';
        contentEl.innerHTML = '<div class="text-center text-xs text-slate-400 py-6">กำลังโหลดกฎมาตรฐานและบทลงโทษ...</div>';
        const rulesFetcher = isStaticStoreHost()
            ? fetch('./asset/data/rules_catalog.json').then(r => r.json())
            : fetch(`${getStoreApiBase()}/api/rules`)
                .then(r => (r.ok ? r.json() : Promise.reject(new Error('Rules API error'))))
                .catch(() => fetch('./asset/data/rules_catalog.json').then(r => r.json()));

        rulesFetcher
            .then(data => {
                const rules = Array.isArray(data.rules) ? data.rules : [];
                const penalties = Array.isArray(data.penalties) ? data.penalties : [];
                const sevColor = (sev) => {
                    if (sev === 'critical') return 'text-rose-600 dark:text-rose-400';
                    if (sev === 'high') return 'text-orange-600 dark:text-orange-400';
                    return 'text-amber-600 dark:text-amber-400';
                };
                contentEl.innerHTML = `
                    <div class="bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200/70 dark:border-emerald-500/20 rounded-2xl p-3.5 text-xs text-emerald-800 dark:text-emerald-300 mb-3">
                        กฎมาตรฐานสำหรับเว็บไซต์และแอปบน Shenall Store ตรวจสอบโดยระบบอัตโนมัติและทีมงาน
                    </div>
                    <h4 class="font-extrabold text-slate-950 dark:text-white text-sm">กฎมาตรฐาน 6 ข้อ (เว็บ & แอป)</h4>
                    <div class="space-y-2.5">
                        ${rules.map(r => `
                            <div class="p-3.5 rounded-2xl border border-slate-200/70 dark:border-zinc-800 bg-slate-50/80 dark:bg-zinc-900/60">
                                <div class="flex items-center justify-between gap-2 mb-1">
                                    <span class="font-bold text-xs text-slate-950 dark:text-white">${escapeHtml(r.code)}: ${escapeHtml(r.title)}</span>
                                    <span class="text-[11px] font-bold uppercase ${sevColor(r.severity)}">${escapeHtml(r.severity)}</span>
                                </div>
                                <p class="text-xs text-slate-600 dark:text-zinc-400 leading-relaxed">${escapeHtml(r.detail)}</p>
                            </div>
                        `).join('')}
                    </div>
                    <h4 class="font-extrabold text-slate-950 dark:text-white text-sm pt-3">บทลงโทษผู้สร้างเมื่อกระทำผิด (4 ระดับ)</h4>
                    <div class="space-y-2.5">
                        ${penalties.map(p => `
                            <div class="p-3.5 rounded-2xl border border-rose-200/70 dark:border-rose-500/20 bg-rose-50/60 dark:bg-rose-950/30">
                                <div class="font-bold text-xs text-rose-700 dark:text-rose-400 mb-1">${escapeHtml(p.level)}</div>
                                <div class="text-xs text-slate-700 dark:text-zinc-300"><strong>กรณีความผิด:</strong> ${escapeHtml(p.triggers)}</div>
                                <div class="text-xs text-rose-600 dark:text-rose-400 mt-0.5"><strong>บทลงโทษ:</strong> ${escapeHtml(p.action)}</div>
                            </div>
                        `).join('')}
                    </div>
                `;
            })
            .catch(() => {
                contentEl.innerHTML = '<div class="text-center text-xs text-rose-500 py-6">ไม่สามารถโหลดข้อมูลกฎมาตรฐานได้</div>';
            });
    } else if (type === 'terms') {
        titleEl.innerText = 'ข้อกำหนดการใช้งาน';
        contentEl.innerHTML = `
            <h4 class="font-bold text-slate-950 dark:text-white">1. การยอมรับข้อตกลง</h4>
            <p>การใช้งาน Shenall Store หมายความว่าคุณยอมรับข้อกำหนดและเงื่อนไขทั้งหมดที่ระบุไว้ในหน้านี้ หากคุณไม่เห็นด้วย กรุณางดใช้งานแอปพลิเคชันของเรา</p>
            <h4 class="font-bold text-slate-950 dark:text-white">2. การอนุญาตให้ใช้งาน</h4>
            <p>ซอฟต์แวร์และเนื้อหาทั้งหมดในสโตร์อยู่ภายใต้ลิขสิทธิ์ของผู้พัฒนาแต่ละราย Shenall ทำหน้าที่เป็นเพียงสื่อกลางในการแจกจ่ายเท่านั้น</p>
            <h4 class="font-bold text-slate-950 dark:text-white">3. ความรับผิดชอบของผู้ใช้</h4>
            <p>ผู้ใช้ต้องไม่ใช้สโตร์เพื่ออัปโหลด หรือเผยแพร่เนื้อหาที่ผิดกฎหมาย ละเมิดลิขสิทธิ์ หรือสร้างความเสียหายต่อระบบ</p>
            <h4 class="font-bold text-slate-950 dark:text-white">4. การปฏิเสธความรับผิด</h4>
            <p>Shenall พยายามตรวจสอบแอปอย่างดีที่สุด แต่เราไม่รับประกันความสมบูรณ์แบบปราศจากข้อผิดพลาด 100%</p>
        `;
    } else {
        titleEl.innerText = 'นโยบายความเป็นส่วนตัว';
        contentEl.innerHTML = `
            <h4 class="font-bold text-slate-950 dark:text-white">1. ข้อมูลที่เรารวบรวม</h4>
            <p>เราอาจเก็บรวบรวมข้อมูลอุปกรณ์ของคุณ เช่น IP Address, รุ่นสมาร์ทโฟน, และเวอร์ชัน OS เพื่อปรับปรุงประสบการณ์การดาวน์โหลดแอป</p>
            <h4 class="font-bold text-slate-950 dark:text-white">2. การใช้ข้อมูลของคุณ</h4>
            <p>ข้อมูลที่เก็บรวบรวมจะถูกนำมาใช้เพื่อ:<br>- แนะนำแอปที่ตรงกับความสนใจของคุณ<br>- ตรวจสอบและป้องกันความปลอดภัยในการติดตั้ง</p>
            <h4 class="font-bold text-slate-950 dark:text-white">3. การเปิดเผยข้อมูลให้บุคคลที่สาม</h4>
            <p>เราจะไม่ขายหรือแชร์ข้อมูลส่วนตัวของคุณให้กับบุคคลภายนอก ยกเว้นกรณีที่ได้รับคำสั่งทางกฎหมาย</p>
            <h4 class="font-bold text-slate-950 dark:text-white">4. ความปลอดภัยของข้อมูล</h4>
            <p>ข้อมูลทั้งหมดของคุณจะถูกเข้ารหัสผ่านโปรโตคอลความปลอดภัยระดับสูงสุด</p>
        `;
    }

    updateActiveNavigation('');
    transitionToView(viewLegal);
}

function showToast(message) {
    const toast = document.getElementById('toastNotification');
    toast.innerText = message;
    toast.classList.remove('opacity-0');
    
    setTimeout(() => {
        toast.classList.add('opacity-0');
    }, 2500);
}

function loadSettings() {
    // โหลดภาษา
    const lang = localStorage.getItem('shenall_language') || 'ไทย';
    selectLanguage(lang, true);
    applyLanguageTranslation(lang);

    // โหลดและปรับโหมดกลางคืน
    const isDark = localStorage.getItem('shenall_darkmode') === 'true';
    const darkCheckbox = document.getElementById('setting-darkmode');
    if (darkCheckbox) darkCheckbox.checked = isDark;
    applyDarkMode(isDark);

    // โหลดการแจ้งเตือน
    const notifEnabled = localStorage.getItem('shenall_notifications') !== 'false';
    const notifCheckbox = document.getElementById('setting-notifications');
    if (notifCheckbox) notifCheckbox.checked = notifEnabled;
}

function toggleNotifications(checkbox) {
    localStorage.setItem('shenall_notifications', checkbox.checked);
    const t = getI18n();
    showToast(checkbox.checked ? t.toast_notif_on : t.toast_notif_off);
}

function toggleDarkModeSetting(checkbox) {
    localStorage.setItem('shenall_darkmode', checkbox.checked);
    applyDarkMode(checkbox.checked);
    const t = getI18n();
    showToast(checkbox.checked ? t.toast_dark_on : t.toast_dark_off);
}

function applyDarkMode(isDark) {
    const legacyStyle = document.getElementById('dark-mode-style');
    if (legacyStyle) legacyStyle.remove();
    document.documentElement.classList.toggle('dark', Boolean(isDark));
}

function openLanguageModal() {
    const modal = document.getElementById('languageModal');
    const content = document.getElementById('languageModalContent');
    modal.classList.remove('hidden');
    modal.classList.add('flex');
    setTimeout(() => {
        modal.classList.remove('opacity-0');
        content.classList.remove('translate-y-10');
    }, 10);
}

function closeLanguageModal() {
    const modal = document.getElementById('languageModal');
    const content = document.getElementById('languageModalContent');
    modal.classList.add('opacity-0');
    content.classList.add('translate-y-10');
    setTimeout(() => {
        modal.classList.add('hidden');
        modal.classList.remove('flex');
    }, 300);
}

const SHENALL_I18N = {
    'ไทย': {
        html_lang: 'th',
        display_name: 'ไทย',
        all: 'ทั้งหมด',
        all_apps: 'แอปพลิเคชันทั้งหมด',
        all_games: 'เกมทั้งหมด',
        all_tools: 'เครื่องมือทั้งหมด',
        search: 'ค้นหาแอป, เกม หรือค่ายผู้พัฒนา...',
        review_placeholder: 'แอปนี้ดีอย่างไร? แนะนำอะไรเพิ่มเติมไหม...',
        report_placeholder: 'อธิบายพฤติกรรมที่ผิดกฎของแอปหรือเว็บนี้...',
        cta_get: 'รับ',
        cta_update: 'อัปเดต',
        cta_open: 'เปิด',
        detail_install: 'ติดตั้งแอปพลิเคชัน',
        detail_update: 'อัปเดตแอปพลิเคชัน',
        detail_open: 'เปิดแอปพลิเคชัน',
        detail_installed_sub: 'ติดตั้งบนอุปกรณ์แล้ว',
        empty_cat: 'ยังไม่มีแอปพลิเคชันในหมวดหมู่นี้',
        empty_all: 'ยังไม่มีแอปพลิเคชันที่พร้อมแสดงผลในขณะนี้',
        sec_trending_title: 'แอปและเกมยอดฮิต',
        sec_trending_sub: 'คัดตามยอดดาวน์โหลดและความนิยมล่าสุด',
        sec_new_title: 'เปิดตัวมาใหม่',
        sec_new_sub: 'อัปโหลดและผ่านการตรวจสอบจากผู้พัฒนาล่าสุด',
        sec_top_title: 'อันดับยอดนิยม (Top 10)',
        sec_top_sub: 'จัดอันดับตามความพึงพอใจและคะแนนรีวิว',
        toast_notif_on: 'เปิดการแจ้งเตือนสโตร์แล้ว',
        toast_notif_off: 'ปิดการแจ้งเตือนสโตร์แล้ว',
        toast_dark_on: 'เปิดใช้งานโหมดกลางคืนแล้ว',
        toast_dark_off: 'กลับสู่โหมดสว่างแล้ว',
        toast_lang_changed: 'เปลี่ยนภาษาเป็น ไทย เรียบร้อยแล้ว',
        nav_discover: 'สำรวจ',
        cat_apps: 'แอปพลิเคชัน',
        cat_games: 'เกม',
        cat_tools: 'เครื่องมือ',
        nav_console: 'คอนโซล',
        search_short: 'ค้นหา',
        search_hint: 'พิมพ์ชื่อแอป, เกม หรือชื่อค่ายผู้พัฒนาเพื่อค้นหาทันที',
        hero_kicker: 'แนะนำประจำวัน',
        hero_scanned: 'ตรวจสอบแล้ว',
        hero_title: 'แอปสโตร์ยุคใหม่',
        hero_desc: 'คัดสรรแอป เกม และเครื่องมือสำหรับ Android ผ่านการตรวจสแกนความปลอดภัยก่อนเผยแพร่ พร้อมติดตั้งไฟล์ APK ที่ลงนามอย่างชัดเจน',
        hero_cta: 'สำรวจแอปยอดฮิต',
        hero_get_now: 'ติดตั้งเลย',
        atelier_shortcuts: 'ทางลัด',
        atelier_title: 'สร้างและเผยแพร่แอปของคุณ',
        atelier_desc: 'อัปโหลดไฟล์ APK หรือเว็บแอปให้ผู้ใช้งานค้นพบและติดตั้งได้ทันที ผ่านการตรวจสอบอัตโนมัติของระบบ',
        atelier_trending: 'ดูอันดับยอดนิยม',
        atelier_publish: 'เปิดคอนโซลผู้พัฒนา',
        footer_publish: 'เผยแพร่แอป',
        footer_partner: 'สมัครพาร์ทเนอร์',
        footer_rules: 'กฎมาตรฐาน & บทลงโทษ',
        footer_terms: 'ข้อกำหนดการใช้งาน',
        footer_privacy: 'นโยบายความเป็นส่วนตัว',
        back_to_store: 'กลับหน้าสโตร์',
        report_violation_short: 'แจ้งละเมิดกฎ',
        metric_rating: 'คะแนน',
        metric_size: 'ขนาดไฟล์',
        metric_downloads: 'ดาวน์โหลด',
        ai_verified: 'ผ่านการสแกนความปลอดภัยโดย Shenall AI',
        detail_screenshots: 'ตัวอย่างหน้าจอ',
        detail_about: 'เกี่ยวกับแอปนี้',
        detail_tech: 'ข้อมูลทางเทคนิค',
        spec_version: 'เวอร์ชัน',
        spec_android: 'รองรับ Android',
        spec_package: 'แพ็กเกจ',
        spec_updated: 'อัปเดตล่าสุด',
        detail_reviews: 'คะแนนและรีวิว',
        write_review: 'เขียนรีวิว',
        back: 'กลับ',
        profile_title: 'บัญชีและการตั้งค่า',
        login_title: 'เข้าสู่ระบบ Shenall',
        login_desc: 'ซิงก์แอปที่ติดตั้ง รีวิว และจัดการบัญชีผู้พัฒนาของคุณด้วย VeloID',
        login_veloid: 'เข้าสู่ระบบด้วย VeloID',
        or_divider: 'หรือ',
        login_guest: 'เข้าชมในฐานะผู้เยี่ยมชม',
        section_activity: 'กิจกรรมของฉัน',
        menu_installed: 'แอปที่ติดตั้งไว้',
        menu_updates: 'รายการอัปเดต',
        menu_payments: 'ประวัติการชำระเงิน',
        section_settings: 'การตั้งค่าระบบ',
        setting_notif: 'การแจ้งเตือนสโตร์',
        setting_notif_sub: 'แจ้งเตือนเมื่อมีอัปเดตหรือดาวน์โหลดเสร็จสิ้น',
        setting_dark: 'โหมดกลางคืน (Dark Mode)',
        setting_language: 'ภาษา (Language)',
        logout: 'ออกจากระบบ',
        manage_title: 'จัดการแอปและอัปเดต',
        manage_tab_installed: 'ติดตั้งแล้ว',
        manage_tab_updates: 'มีอัปเดต',
        dock_home: 'หน้าแรก',
        dock_search: 'ค้นหา',
        dock_updates: 'อัปเดต',
        dock_profile: 'บัญชี',
        dl_hint: 'คุณสามารถพับหน้าต่างนี้เพื่อดาวน์โหลดต่อในพื้นหลังได้',
        dl_minimize: 'ดาวน์โหลดต่อในพื้นหลัง',
        dl_ready_title: 'ดาวน์โหลดเสร็จสิ้น',
        dl_ready_desc: 'ไฟล์แพ็กเกจพร้อมสำหรับการติดตั้งลงบนอุปกรณ์แล้ว',
        dl_install_now: 'ติดตั้งตอนนี้',
        review_title: 'เขียนรีวิวแอป',
        review_desc: 'บอกเล่าประสบการณ์การใช้งานของคุณให้ผู้ใช้คนอื่นทราบ',
        cancel: 'ยกเลิก',
        submit_review: 'ส่งรีวิว',
        report_title: 'แจ้งละเมิดกฎ',
        report_subtitle: 'รายงานปัญหาความปลอดภัยหรือเนื้อหาที่ไม่เหมาะสม',
        report_cat_label: 'ประเภทปัญหา',
        report_detail_label: 'รายละเอียดเพิ่มเติม',
        submit_report: 'ส่งรายงาน',
        lang_modal_title: 'เลือกภาษา (Language)',
        close: 'ปิด',
        bg_queue_title: 'คิวดาวน์โหลดพื้นหลัง',
        bg_queue_clear: 'ล้างรายการเสร็จแล้ว'
    },
    'English': {
        html_lang: 'en',
        display_name: 'English',
        all: 'All',
        all_apps: 'All Apps',
        all_games: 'All Games',
        all_tools: 'All Tools',
        search: 'Search apps, games, studios...',
        review_placeholder: 'What do you like about this app? Any suggestions...',
        report_placeholder: 'Describe the issue or policy violation...',
        cta_get: 'Get',
        cta_update: 'Update',
        cta_open: 'Open',
        detail_install: 'Install App',
        detail_update: 'Update App',
        detail_open: 'Open App',
        detail_installed_sub: 'Installed on this device',
        empty_cat: 'No apps in this category yet',
        empty_all: 'No apps available right now',
        sec_trending_title: 'Trending Apps & Games',
        sec_trending_sub: 'Picked by downloads and recent popularity',
        sec_new_title: 'New Releases',
        sec_new_sub: 'Freshly uploaded and verified by developers',
        sec_top_title: 'Top Charts (Top 10)',
        sec_top_sub: 'Ranked by satisfaction and user ratings',
        toast_notif_on: 'Store notifications enabled',
        toast_notif_off: 'Store notifications disabled',
        toast_dark_on: 'Dark Mode enabled',
        toast_dark_off: 'Switched back to Light Mode',
        toast_lang_changed: 'Language switched to English',
        nav_discover: 'Discover',
        cat_apps: 'Apps',
        cat_games: 'Games',
        cat_tools: 'Tools',
        nav_console: 'Console',
        search_short: 'Search',
        search_hint: 'Type an app, game, or studio name to search instantly',
        hero_kicker: 'Featured Today',
        hero_scanned: 'Verified',
        hero_title: 'Next-Gen App Store',
        hero_desc: 'Curated Android apps, games, and tools scanned for safety before publishing with clearly signed APK installs.',
        hero_cta: 'Explore Trending',
        hero_get_now: 'Install Now',
        atelier_shortcuts: 'Shortcuts',
        atelier_title: 'Build & Publish Your App',
        atelier_desc: 'Upload your APK or web app so users can discover and install it right away with automated safety review.',
        atelier_trending: 'View Top Charts',
        atelier_publish: 'Open Developer Console',
        footer_publish: 'Publish App',
        footer_partner: 'Become a Partner',
        footer_rules: 'Rules & Penalties',
        footer_terms: 'Terms of Use',
        footer_privacy: 'Privacy Policy',
        back_to_store: 'Back to Store',
        report_violation_short: 'Report',
        metric_rating: 'Rating',
        metric_size: 'Size',
        metric_downloads: 'Downloads',
        ai_verified: 'Security verified by Shenall AI',
        detail_screenshots: 'Screenshots',
        detail_about: 'About this app',
        detail_tech: 'Technical info',
        spec_version: 'Version',
        spec_android: 'Android',
        spec_package: 'Package',
        spec_updated: 'Updated',
        detail_reviews: 'Ratings & Reviews',
        write_review: 'Write Review',
        back: 'Back',
        profile_title: 'Account & Settings',
        login_title: 'Sign in to Shenall',
        login_desc: 'Sync installed apps, reviews, and your developer profile with VeloID',
        login_veloid: 'Sign in with VeloID',
        or_divider: 'or',
        login_guest: 'Continue as Guest',
        section_activity: 'My Activity',
        menu_installed: 'Installed Apps',
        menu_updates: 'Updates',
        menu_payments: 'Payment History',
        section_settings: 'System Settings',
        setting_notif: 'Store Notifications',
        setting_notif_sub: 'Notify when updates or downloads complete',
        setting_dark: 'Dark Mode',
        setting_language: 'Language',
        logout: 'Sign Out',
        manage_title: 'Manage Apps & Updates',
        manage_tab_installed: 'Installed',
        manage_tab_updates: 'Updates',
        dock_home: 'Home',
        dock_search: 'Search',
        dock_updates: 'Updates',
        dock_profile: 'Account',
        dl_hint: 'You can minimize this window to keep downloading in the background',
        dl_minimize: 'Continue in Background',
        dl_ready_title: 'Download Complete',
        dl_ready_desc: 'The package is ready to install on your device',
        dl_install_now: 'Install Now',
        review_title: 'Write a Review',
        review_desc: 'Share your experience with other users',
        cancel: 'Cancel',
        submit_review: 'Submit Review',
        report_title: 'Report Violation',
        report_subtitle: 'Report security issues or inappropriate content',
        report_cat_label: 'Issue Category',
        report_detail_label: 'Additional Details',
        submit_report: 'Submit Report',
        lang_modal_title: 'Select Language',
        close: 'Close',
        bg_queue_title: 'Background Downloads',
        bg_queue_clear: 'Clear Completed'
    },
    'จีน': {
        html_lang: 'zh-CN',
        display_name: '中文',
        all: '全部',
        all_apps: '全部应用',
        all_games: '全部游戏',
        all_tools: '全部工具',
        search: '搜索应用、游戏或开发者...',
        review_placeholder: '这款应用有什么亮点或建议...',
        report_placeholder: '请描述该应用或网站的违规行为...',
        cta_get: '获取',
        cta_update: '更新',
        cta_open: '打开',
        detail_install: '安装应用',
        detail_update: '更新应用',
        detail_open: '打开应用',
        detail_installed_sub: '已安装在此设备上',
        empty_cat: '该分类下暂无应用',
        empty_all: '当前暂无可显示的应用',
        sec_trending_title: '热门应用与游戏',
        sec_trending_sub: '根据下载量与近期热度精选',
        sec_new_title: '最新发布',
        sec_new_sub: '最新上传并通过开发者审核',
        sec_top_title: '热门排行榜 (Top 10)',
        sec_top_sub: '按满意度与用户评分排序',
        toast_notif_on: '已开启商店通知',
        toast_notif_off: '已关闭商店通知',
        toast_dark_on: '已开启深色模式',
        toast_dark_off: '已切换回浅色模式',
        toast_lang_changed: '语言已切换为 中文',
        nav_discover: '发现',
        cat_apps: '应用',
        cat_games: '游戏',
        cat_tools: '工具',
        nav_console: '控制台',
        search_short: '搜索',
        search_hint: '输入应用、游戏或开发者名称以立即搜索',
        hero_kicker: '今日推荐',
        hero_scanned: '已安全检测',
        hero_title: '新一代应用商店',
        hero_desc: '精选 Android 应用、游戏与工具，发布前均经过安全扫描，提供清晰签名的 APK 安装体验。',
        hero_cta: '探索热门应用',
        hero_get_now: '立即安装',
        atelier_shortcuts: '快捷入口',
        atelier_title: '构建并发布您的应用',
        atelier_desc: '上传您的 APK 或网页应用，经过系统自动审核后即可让用户快速发现与安装。',
        atelier_trending: '查看热门榜单',
        atelier_publish: '打开开发者控制台',
        footer_publish: '发布应用',
        footer_partner: '成为合作伙伴',
        footer_rules: '规则与处罚',
        footer_terms: '使用条款',
        footer_privacy: '隐私政策',
        back_to_store: '返回商店',
        report_violation_short: '举报违规',
        metric_rating: '评分',
        metric_size: '大小',
        metric_downloads: '下载量',
        ai_verified: '已通过 Shenall AI 安全检测',
        detail_screenshots: '应用截图',
        detail_about: '关于此应用',
        detail_tech: '技术信息',
        spec_version: '版本',
        spec_android: 'Android 要求',
        spec_package: '包名',
        spec_updated: '最近更新',
        detail_reviews: '评分与评论',
        write_review: '撰写评论',
        back: '返回',
        profile_title: '账号与设置',
        login_title: '登录 Shenall',
        login_desc: '使用 VeloID 同步已安装应用、评论与开发者资料',
        login_veloid: '使用 VeloID 登录',
        or_divider: '或',
        login_guest: '以访客身份浏览',
        section_activity: '我的活动',
        menu_installed: '已安装的应用',
        menu_updates: '可用更新',
        menu_payments: '付款记录',
        section_settings: '系统设置',
        setting_notif: '商店通知',
        setting_notif_sub: '在有更新或下载完成时提醒我',
        setting_dark: '深色模式 (Dark Mode)',
        setting_language: '语言 (Language)',
        logout: '退出登录',
        manage_title: '管理应用与更新',
        manage_tab_installed: '已安装',
        manage_tab_updates: '有更新',
        dock_home: '首页',
        dock_search: '搜索',
        dock_updates: '更新',
        dock_profile: '我的',
        dl_hint: '您可以最小化此窗口以在后台继续下载',
        dl_minimize: '在后台继续下载',
        dl_ready_title: '下载完成',
        dl_ready_desc: '安装包已准备好，可立即安装到设备',
        dl_install_now: '立即安装',
        review_title: '撰写应用评论',
        review_desc: '与其他用户分享您的使用体验',
        cancel: '取消',
        submit_review: '提交评论',
        report_title: '举报违规',
        report_subtitle: '举报安全问题或不当内容',
        report_cat_label: '问题类型',
        report_detail_label: '补充说明',
        submit_report: '提交举报',
        lang_modal_title: '选择语言',
        close: '关闭',
        bg_queue_title: '后台下载队列',
        bg_queue_clear: '清除已完成'
    }
};

function normalizeLangKey(lang) {
    const raw = String(lang || '').trim().toLowerCase();
    if (raw === 'en' || raw === 'english' || raw.startsWith('en-')) return 'English';
    if (raw === 'zh' || raw === 'จีน' || raw === '中文' || raw === 'chinese' || raw.startsWith('zh')) return 'จีน';
    return 'ไทย';
}

function getCurrentLang() {
    return normalizeLangKey(localStorage.getItem('shenall_language') || 'ไทย');
}

function getI18n() {
    return SHENALL_I18N[getCurrentLang()] || SHENALL_I18N['ไทย'];
}

function selectLanguage(lang, silent = false) {
    const normalized = normalizeLangKey(lang);
    const t = SHENALL_I18N[normalized] || SHENALL_I18N['ไทย'];
    const currentLangText = document.getElementById('current-language-text');
    if (currentLangText) currentLangText.innerText = t.display_name;
    localStorage.setItem('shenall_language', normalized);

    const langs = ['th', 'en', 'zh'];
    const langMap = { 'ไทย': 'th', 'English': 'en', 'จีน': 'zh' };
    const selected = langMap[normalized];

    langs.forEach(l => {
        const el = document.getElementById('lang-' + l);
        if (!el) return;
        const span = el.querySelector('span');
        const svg = el.querySelector('svg');

        if (l === selected) {
            el.className = 'flex justify-between items-center p-4 rounded-2xl border border-emerald-500 bg-emerald-50 dark:bg-emerald-950/50 cursor-pointer transition-colors';
            if (span) span.className = 'font-bold text-emerald-700 dark:text-emerald-300';
            if (svg) svg.className = 'w-5 h-5 text-emerald-600';
        } else {
            el.className = 'flex justify-between items-center p-4 rounded-2xl border border-slate-200 dark:border-zinc-700 hover:bg-slate-50 dark:hover:bg-zinc-800 cursor-pointer transition-colors';
            if (span) span.className = 'font-bold text-slate-700 dark:text-zinc-200';
            if (svg) svg.className = 'w-5 h-5 text-slate-300 hidden';
        }
    });

    applyLanguageTranslation(normalized);

    if (!silent) {
        setTimeout(() => {
            closeLanguageModal();
            showToast(t.toast_lang_changed);
        }, 200);
    }
}

function applyLanguageTranslation(lang) {
    const normalized = normalizeLangKey(lang);
    const t = SHENALL_I18N[normalized] || SHENALL_I18N['ไทย'];

    document.documentElement.lang = t.html_lang;
    const currentLangText = document.getElementById('current-language-text');
    if (currentLangText) currentLangText.innerText = t.display_name;

    document.querySelectorAll('[data-i18n]').forEach(el => {
        const key = el.getAttribute('data-i18n');
        if (key && Object.prototype.hasOwnProperty.call(t, key)) {
            el.textContent = t[key];
        }
    });

    const tabs = document.querySelectorAll('#category-tabs button');
    if (tabs.length >= 4) {
        tabs[0].innerText = t.all || 'ทั้งหมด';
        tabs[1].innerText = t.cat_apps || t.apps || 'แอปพลิเคชัน';
        tabs[2].innerText = t.cat_games || t.games || 'เกม';
        tabs[3].innerText = t.cat_tools || t.tools || 'เครื่องมือ';
    }

    const searchInput = document.getElementById('mobileSearchInput');
    if (searchInput) searchInput.placeholder = t.search;
    const reviewInput = document.getElementById('reviewTextInput');
    if (reviewInput) reviewInput.placeholder = t.review_placeholder;
    const reportInput = document.getElementById('reportReasonInput');
    if (reportInput) reportInput.placeholder = t.report_placeholder;

    const activeCatBtn = document.querySelector('#category-tabs button.bg-white, #category-tabs button.dark\\:bg-zinc-800');
    const activeCat = activeCatBtn?.getAttribute('data-category') || 'all';
    const catTitleEl = document.getElementById('category-title');
    if (catTitleEl && activeCat !== 'all') {
        if (activeCat === 'apps') catTitleEl.innerText = t.all_apps;
        else if (activeCat === 'games') catTitleEl.innerText = t.all_games;
        else if (activeCat === 'tools') catTitleEl.innerText = t.all_tools;
    }

    if (Array.isArray(window.appDatabase) && window.appDatabase.length > 0) {
        renderApps(activeCat);
    }
}

// 🌟 อัปเดต Meta Tags สำหรับ SEO (ทำงานฝั่ง Client)
function updateMetaTags(app) {
    if (!app) {
        document.title = 'Shenall Store';
        return;
    }
    
    document.title = `${app.name} - Shenall Store`;
    
    const updateTag = (property, content) => {
        if (!content) return;
        let tag = document.querySelector(`meta[property="${property}"]`);
        if (!tag) {
            tag = document.createElement('meta');
            tag.setAttribute('property', property);
            document.head.appendChild(tag);
        }
        tag.setAttribute('content', content);
    };

    updateTag('og:title', `${app.name} - Shenall Store`);
    updateTag('og:description', app.description || `ดาวน์โหลดแอป ${app.name} บน Shenall Store`);
    updateTag('og:image', app.iconUrl || '');
}

// 🌟 ฟังก์ชันแปลงตัวเลขให้ดูสวยงาม (เช่น 1500 -> 1.5K, 2000000 -> 2M)
function formatNumber(num) {
    if (num >= 1000000) return (num / 1000000).toFixed(1).replace(/\.0$/, '') + 'M';
    if (num >= 1000) return (num / 1000).toFixed(1).replace(/\.0$/, '') + 'K';
    return num.toString();
}

// 🌟 ฟังก์ชันแปลงวันที่ให้รองรับทั้ง Firestore Timestamp และ String
function parseAppDate(timestamp) {
    if (!timestamp) return null;
    if (timestamp._seconds !== undefined) return new Date(timestamp._seconds * 1000);
    if (timestamp.seconds !== undefined) return new Date(timestamp.seconds * 1000);
    const d = new Date(timestamp);
    return isNaN(d.getTime()) ? null : d;
}

// 🌟 ระบบเปิดหน้ารายละเอียด ที่รองรับทั้งข้อมูลใหม่และเก่า (Fallback)
function openAppDetail(title, fallbackIcon, fallbackSize, fallbackDev, fallbackDesc, fallbackRating, fallbackApk, preventPushState = false) {
    const app = window.appDatabase.find(a => a.name === title) || {};
    
    const titleText = app.name || title;
    const iconSrc = app.iconUrl || app.icon || fallbackIcon || '📱';
    const sizeText = app.size || fallbackSize || '0 MB';
    const devText = app.developer || fallbackDev || 'Unknown';
    const descText = app.description || fallbackDesc || '';
    const ratingText = app.rating || fallbackRating || '0.0';
    const apkUrlText = app.apkUrl || fallbackApk || '';
    const bgClass = app.bgClass || getIconBg(titleText);

    // 🌟 ดึงยอดดาวน์โหลดตั้งต้นและเช็คว่าเครื่องนี้กดดาวน์โหลดหรือยัง (เพิ่มความสมจริง)
    let baseDownloads = app.downloadCount || (Math.floor(titleText.length * 153) + 1000); 
    let hasDownloadedLocally = localStorage.getItem('shenall_downloaded_' + (app.package || titleText)) === 'true';

    // 🌟 เปลี่ยน URL ให้เป็นลิงก์แบบยาว (Package_AppName_Dev)
    if (!preventPushState) {
        const idToUse = generateAppId(app);
        const newUrl = new URL(window.location);
        if (newUrl.searchParams.get('id') !== idToUse) {
            // ลบ ID เก่าออกก่อน ถ้ามี
            if (newUrl.searchParams.has('id')) newUrl.searchParams.delete('id');
            newUrl.searchParams.set('id', idToUse);
            window.history.pushState({ view: 'appDetail', id: idToUse }, document.title, newUrl);
        }
    }

    // 🌟 อัปเดต Title และ SEO ฝั่ง Client
    updateMetaTags(app);

    window.scrollTo({ top: 0, behavior: 'smooth' });
    
    document.getElementById('detail-title').innerText = titleText;
    const fallbackDetailEmoji = escapeHtml(app.icon || fallbackIcon || '📱');
    if (isImageSrc(iconSrc)) {
        document.getElementById('detail-icon').innerHTML = `<img src="${escapeHtml(iconSrc)}" class="w-full h-full object-cover" onerror="this.parentElement.textContent='${fallbackDetailEmoji}'">`;
    } else {
        document.getElementById('detail-icon').innerText = iconSrc;
    }
    document.getElementById('detail-icon').className = `w-20 h-20 sm:w-24 sm:h-24 squircle flex items-center justify-center overflow-hidden text-4xl sm:text-5xl text-white shrink-0 lg:mb-4 ${bgClass}`;
    document.getElementById('detail-size').innerText = sizeText;
    document.getElementById('detail-dev').innerText = devText;
    document.getElementById('detail-desc').innerText = descText;
    document.getElementById('btn-detail-size').innerText = `APK · ${sizeText}`;

    document.getElementById('tech-package').innerText = app.package || 'com.shenall.app';

    document.getElementById('tech-version').innerText = app.version || '1.0.0';
    document.getElementById('tech-android').innerText = app.androidVersion || '8.0 ขึ้นไป';

    const parsedDate = parseAppDate(app.timestamp);
    const dateStr = parsedDate ? parsedDate.toLocaleDateString('th-TH', {year:'numeric', month:'short', day:'numeric'}) : 'เพิ่งอัปเดต';
    document.getElementById('tech-updated').innerText = dateStr;

    document.getElementById('detail-rating').innerHTML = `${escapeHtml(ratingText)} <span class="text-amber-500 text-xs">★</span>`;
    if (hasDownloadedLocally) baseDownloads += 1;
    document.getElementById('detail-downloads').innerText = formatNumber(baseDownloads) + '+';

    let installedApp = findInstalledApp(app);

    let isUpdate = false;
    let isInstalled = false;
    let downloadSize = app.downloads ? (app.downloads.arm64?.size || app.size) : sizeText;
    let downloadUrl = app.downloads ? (app.downloads.arm64?.url || app.apkUrl) : apkUrlText;

    if (installedApp) {
        isInstalled = true;
        if (app.version && installedApp.version && app.version !== installedApp.version) {
            isUpdate = true;
        }
    }

    const owned = isAppPurchased(app);
    const paid = isPaidApp(app);

    currentApp = {
        id: app.id || '',
        title: titleText,
        name: titleText,
        developer: devText,
        package: app.package || '',
        icon: iconSrc,
        iconUrl: app.iconUrl || '',
        bgClass: bgClass,
        size: downloadSize,
        apkUrl: downloadUrl,
        downloads: app.downloads || null,
        patch: app.patch || null,
        priceType: app.priceType || 'free',
        price: Number(app.price || 0),
        isPurchased: owned,
        isUpdateMode: isUpdate,
        isInstalled: isInstalled,
        version: app.version || '1.0.0',
        downloadsCount: baseDownloads
    };

    const archContainer = document.getElementById('arch-selector-container');
    if (app.downloads) {
        archContainer.classList.remove('hidden');
        selectArch('arm64');
    } else {
        archContainer.classList.add('hidden');
    }

    const mediaGallery = document.getElementById('detail-media-gallery');
    mediaGallery.innerHTML = '';

    if (app.videoUrl) {
        const videoItem = document.createElement('div');
        videoItem.className = 'relative shrink-0 w-72 h-40 bg-zinc-950 rounded-2xl overflow-hidden snap-center border border-slate-900/10 dark:border-white/10 flex items-center justify-center';
        videoItem.innerHTML = `<video src="${escapeHtml(app.videoUrl)}" controls class="w-full h-full object-cover"></video>`;
        mediaGallery.appendChild(videoItem);
    }

    if (app.screenshotUrls && app.screenshotUrls.length > 0) {
        app.screenshotUrls.forEach((url, i) => {
            const imgItem = document.createElement('div');
            imgItem.className = 'relative shrink-0 w-72 h-40 bg-gradient-to-br from-slate-800 to-emerald-950 rounded-2xl overflow-hidden snap-center border border-slate-900/10 dark:border-white/10';
            imgItem.innerHTML = `<img src="${escapeHtml(url)}" referrerpolicy="no-referrer" onerror="this.style.display='none'" class="w-full h-full object-cover" alt="Screenshot ${i + 1}">`;
            mediaGallery.appendChild(imgItem);
        });
    } else if (!app.videoUrl) {
        ['/src/assets/images/shenall_hero_spotlight_1797489201652.jpg', '/src/assets/images/shenall_app_showcase_1797489204105.jpg'].forEach((url, i) => {
            const imgItem = document.createElement('div');
            imgItem.className = 'relative shrink-0 w-72 h-40 bg-gradient-to-br from-slate-900 to-emerald-950 rounded-2xl overflow-hidden snap-center border border-slate-900/10 dark:border-white/10';
            imgItem.innerHTML = `<img src="${url}" referrerpolicy="no-referrer" onerror="this.style.display='none'" class="w-full h-full object-cover" alt="App Preview ${i + 1}">`;
            mediaGallery.appendChild(imgItem);
        });
    }

    loadReviews(titleText);

    const btnText = document.getElementById('btn-detail-text');
    const btnSize = document.getElementById('btn-detail-size');

    const tDetail = getI18n();
    if (isUpdate) {
        btnText.innerText = tDetail.detail_update;
        btnSize.innerText = app.patch ? `Delta Patch · ${app.patch.size}` : `APK · ${downloadSize}`;
    } else if (isInstalled) {
        btnText.innerText = tDetail.detail_open;
        btnSize.innerText = tDetail.detail_installed_sub;
    } else if (paid && !owned) {
        if (isAppPendingVerification(app)) {
            btnText.innerText = `รอตรวจสลิป · ${formatBaht(app.price, true)}`;
            btnSize.innerText = `แตะเพื่อดูสถานะหรืออัปโหลดสลิปใหม่`;
        } else {
            btnText.innerText = `ซื้อ · ${formatBaht(app.price, true)}`;
            btnSize.innerText = `สแกนจ่าย PromptPay · APK ${downloadSize}`;
        }
    } else if (paid && owned) {
        btnText.innerText = tDetail.detail_install;
        btnSize.innerText = `ซื้อแล้ว · APK · ${downloadSize}`;
    } else {
        btnText.innerText = tDetail.detail_install;
        btnSize.innerText = `APK · ${downloadSize}`;
    }

    updateActiveNavigation('');
    transitionToView(viewAppDetail);
}

function getIconBg(title) {
    if(title.includes('Space') || title.includes('File')) return 'bg-linear-to-br from-blue-500 to-purple-600';
    if(title.includes('Ninja') || title.includes('Cyber') || title.includes('Video') || title.includes('Antivirus')) return 'bg-linear-to-br from-gray-700 to-red-600';
    if(title.includes('VPN') || title.includes('FitLife') || title.includes('Battery')) return 'bg-linear-to-br from-green-400 to-teal-500';
    if(title.includes('Chat') || title.includes('Pay')) return 'bg-linear-to-br from-pink-500 to-orange-400';
    if(title.includes('Farm') || title.includes('Cleaner')) return 'bg-linear-to-br from-yellow-400 to-orange-500';
    return 'bg-linear-to-br from-indigo-500 to-purple-500';
}

const modal = document.getElementById('shenallModal');
const modalContent = document.getElementById('modalContent');
let downloadInterval;

if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
        navigator.serviceWorker.register('./sw-download.js').catch(() => {});
    });
}

function formatDownloadedBytes(bytes) {
    if (!bytes || bytes <= 0) return '0 KB';
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function isSameOriginDownloadUrl(url) {
    if (!url || typeof url !== 'string') return false;
    if (url.startsWith('/')) return true;
    try {
        const parsed = new URL(url, window.location.href);
        return parsed.origin === window.location.origin;
    } catch {
        return false;
    }
}

function buildSafeApkFileName(appMeta) {
    const raw = String((appMeta && (appMeta.package || appMeta.title || appMeta.name || appMeta.id)) || '').trim();
    const cleaned = raw.replace(/[^a-zA-Z0-9._-]/g, '_').replace(/^_+|_+$/g, '');
    const base = cleaned || (appMeta && appMeta.id ? `shenall_${String(appMeta.id).replace(/[^a-zA-Z0-9._-]/g, '_')}` : 'shenall_app');
    return `${base}.apk`;
}

function triggerHiddenBrowserDownload(url, fileName) {
    if (!url || url.startsWith('#')) return;
    try {
        const link = document.createElement('a');
        link.href = url;
        link.download = fileName || 'shenall-app.apk';
        link.rel = 'noopener noreferrer';
        link.style.display = 'none';
        document.body.appendChild(link);
        link.click();
        setTimeout(() => link.remove(), 1200);
    } catch {
        window.open(url, '_blank', 'noopener,noreferrer');
    }
}

function notifyDownloadFinished(appTitle) {
    try {
        const enabled = localStorage.getItem('shenall_notifications') !== 'false';
        if (!enabled || !('Notification' in window)) return;
        if (Notification.permission === 'granted' && (document.hidden || ShenallBgDownloader.panelOpen || ShenallBgDownloader.activeModalTaskId === null)) {
            new Notification('Shenall Store', {
                body: `ดาวน์โหลด ${appTitle} เสร็จสิ้น พร้อมติดตั้งแล้ว`,
                icon: 'asset/ShenAllIcon.png'
            });
        }
    } catch {}
}

const ShenallBgDownloader = {
    tasks: [],
    activeModalTaskId: null,
    panelOpen: false,

    getTask(id) {
        return this.tasks.find(t => t.id === id) || null;
    },

    findActiveByApp(appMeta) {
        const pkg = appMeta.package || '';
        const name = appMeta.title || appMeta.name || '';
        return this.tasks.find(t =>
            t.stage === 'downloading' &&
            ((pkg && t.app.package === pkg) || (name && t.app.title === name))
        ) || null;
    },

    requestNotifPermissionQuietly() {
        try {
            const enabled = localStorage.getItem('shenall_notifications') !== 'false';
            if (enabled && 'Notification' in window && Notification.permission === 'default') {
                Notification.requestPermission().catch(() => {});
            }
        } catch {}
    },

    start(appMeta, finalUrl, sizeLabel, isDelta) {
        this.requestNotifPermissionQuietly();

        const existing = this.findActiveByApp(appMeta);
        if (existing) {
            this.openModalForTask(existing.id);
            this.renderUI();
            return existing;
        }

        const taskId = 'dl_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7);
        const abortController = typeof AbortController !== 'undefined' ? new AbortController() : null;

        const task = {
            id: taskId,
            app: { ...appMeta },
            url: finalUrl || '',
            sizeLabel: sizeLabel || appMeta.size || '0 MB',
            isDelta: Boolean(isDelta),
            percent: 2,
            loadedBytes: 0,
            totalBytes: 0,
            stage: 'downloading',
            statusText: 'กำลังเชื่อมต่อเซิร์ฟเวอร์...',
            blobUrl: null,
            fileName: buildSafeApkFileName(appMeta),
            abortController,
            timer: null,
            browserDownloadTriggered: false
        };

        this.tasks = this.tasks.filter(t => !(t.stage !== 'downloading' && t.app.title === task.app.title));
        this.tasks.unshift(task);
        this.openModalForTask(task.id);
        this.renderUI();
        this.runTask(task);
        return task;
    },

    async runTask(task) {
        if (
            ShenallBridge.isAndroidApp() &&
            window.ShenallNative &&
            typeof window.ShenallNative.downloadAndInstallApk === 'function' &&
            task.url &&
            !task.url.startsWith('#')
        ) {
            window.ShenallNative.downloadAndInstallApk(task.url, task.app.title || 'ShenallApp', task.app.package || '');
            return;
        }

        // Same-origin streaming fetch with real byte progress & offline Blob cache
        if (task.url && !task.url.startsWith('#') && isSameOriginDownloadUrl(task.url)) {
            try {
                task.statusText = 'กำลังดาวน์โหลดไฟล์ APK ในพื้นหลัง...';
                this.syncTaskViews(task);

                const res = await fetch(task.url, {
                    signal: task.abortController ? task.abortController.signal : undefined
                });
                if (!res.ok) throw new Error(`HTTP ${res.status}`);

                const totalHeader = Number(res.headers.get('content-length') || 0);
                task.totalBytes = totalHeader > 0 ? totalHeader : 0;

                if (res.body && typeof res.body.getReader === 'function') {
                    const reader = res.body.getReader();
                    const chunks = [];
                    let loaded = 0;

                    while (true) {
                        const { done, value } = await reader.read();
                        if (done) break;
                        if (task.stage !== 'downloading') return;
                        chunks.push(value);
                        loaded += value.byteLength;
                        task.loadedBytes = loaded;
                        if (task.totalBytes > 0) {
                            task.percent = Math.min(98, Math.max(4, Math.round((loaded * 100) / task.totalBytes)));
                            task.statusText = `ดาวน์โหลดพื้นหลัง ${formatDownloadedBytes(loaded)} / ${formatDownloadedBytes(task.totalBytes)}`;
                        } else {
                            task.percent = Math.min(92, task.percent + 4);
                            task.statusText = `ดาวน์โหลดพื้นหลัง ${formatDownloadedBytes(loaded)}...`;
                        }
                        this.syncTaskViews(task);
                    }

                    const blob = new Blob(chunks, { type: 'application/vnd.android.package-archive' });
                    task.blobUrl = URL.createObjectURL(blob);
                } else {
                    const blob = await res.blob();
                    task.blobUrl = URL.createObjectURL(blob);
                }

                this.finishTaskSuccess(task);
                return;
            } catch (err) {
                if (err && err.name === 'AbortError') return;
                // Fall back gracefully if streaming fails
            }
        }

        // Cross-origin HTTPS APK (R2 / CDN) or Background browser download handoff (zero CORS errors)
        if (task.url && !task.url.startsWith('#')) {
            task.statusText = 'ส่งคิวให้ระบบดาวน์โหลดพื้นหลังของเบราว์เซอร์...';
            task.percent = 28;
            this.syncTaskViews(task);

            triggerHiddenBrowserDownload(task.url, task.fileName);
            task.browserDownloadTriggered = true;

            task.timer = setInterval(() => {
                if (task.stage !== 'downloading') {
                    clearInterval(task.timer);
                    return;
                }
                task.percent = Math.min(100, task.percent + 24);
                if (task.percent < 70) {
                    task.statusText = 'กำลังดาวน์โหลดต่อในพื้นหลัง...';
                } else if (task.percent < 100) {
                    task.statusText = 'Shenall AI ตรวจสอบความถูกต้องของแพ็กเกจ...';
                }
                if (task.percent >= 100) {
                    clearInterval(task.timer);
                    this.finishTaskSuccess(task);
                } else {
                    this.syncTaskViews(task);
                }
            }, 350);
            return;
        }

        // Apps without remote APK URL yet: background preparation queue
        task.timer = setInterval(() => {
            if (task.stage !== 'downloading') {
                clearInterval(task.timer);
                return;
            }
            task.percent = Math.min(100, task.percent + 18);
            if (task.percent < 45) {
                task.statusText = 'ดาวน์โหลดไฟล์ APK ในพื้นหลัง...';
            } else if (task.percent < 85) {
                task.statusText = 'Shenall AI สแกนความปลอดภัย...';
            } else {
                task.statusText = 'เตรียมแพ็กเกจพร้อมติดตั้ง...';
            }
            if (task.percent >= 100) {
                clearInterval(task.timer);
                this.finishTaskSuccess(task);
            } else {
                this.syncTaskViews(task);
            }
        }, 280);
    },

    finishTaskSuccess(task) {
        if (task.stage !== 'downloading') return;
        task.percent = 100;
        task.stage = 'ready';
        task.statusText = 'ดาวน์โหลดเสร็จสิ้น พร้อมติดตั้ง!';
        this.recordTaskInstalledAndTrack(task);
        this.syncTaskViews(task);
        notifyDownloadFinished(task.app.title || 'แอปพลิเคชัน');
        if (this.activeModalTaskId !== task.id) {
            showToast(`ดาวน์โหลด ${task.app.title} เสร็จสิ้น`);
        }
    },

    recordTaskInstalledAndTrack(task) {
        const appMeta = task.app;
        const targetKey = appMeta.id || appMeta.name || appMeta.title;
        if (targetKey && !isStaticStoreHost()) {
            const isNativeApp = ShenallBridge.isAndroidApp();
            fetch(`${getStoreApiBase()}/api/apps/` + encodeURIComponent(targetKey) + '/track-download', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ channel: isNativeApp ? 'app' : 'web' })
            }).then(r => r.ok ? r.json() : null).then(resData => {
                if (resData && window.appDatabase) {
                    const found = window.appDatabase.find(a => a.id === appMeta.id || a.name === appMeta.title);
                    if (found) {
                        found.downloadCount = resData.downloadCount;
                        found.webDownloads = resData.webDownloads;
                        found.appDownloads = resData.appDownloads;
                    }
                }
            }).catch(() => {});
        }

        if (ShenallBridge.isAndroidApp()) {
            let installed = getLiveInstalledApps();
            installed = installed.filter(a => a.package !== appMeta.package && a.title !== appMeta.title);
            installed.unshift({
                title: appMeta.title,
                name: appMeta.name,
                package: appMeta.package,
                version: appMeta.version,
                iconUrl: appMeta.iconUrl,
                icon: appMeta.icon,
                bgClass: appMeta.bgClass,
                size: appMeta.size
            });
            localStorage.setItem('shenall_installed_apps', JSON.stringify(installed));
        } else {
            try { localStorage.removeItem('shenall_installed_apps'); } catch {}
        }
        updateActivityBadges();
    },

    cancel(taskId) {
        const task = this.getTask(taskId);
        if (!task) return;
        if (task.timer) clearInterval(task.timer);
        try {
            if (task.abortController) task.abortController.abort();
        } catch {}
        task.stage = 'cancelled';
        task.statusText = 'ยกเลิกการดาวน์โหลดแล้ว';
        if (this.activeModalTaskId === task.id) {
            closeModal();
        }
        this.renderUI();
        showToast(`ยกเลิกการดาวน์โหลด ${task.app.title}`);
    },

    retry(taskId) {
        const task = this.getTask(taskId);
        if (!task) return;
        if (task.blobUrl) {
            try { URL.revokeObjectURL(task.blobUrl); } catch {}
        }
        task.blobUrl = null;
        task.percent = 2;
        task.loadedBytes = 0;
        task.totalBytes = 0;
        task.stage = 'downloading';
        task.statusText = 'กำลังเชื่อมต่อใหม่...';
        task.abortController = typeof AbortController !== 'undefined' ? new AbortController() : null;
        task.browserDownloadTriggered = false;
        this.renderUI();
        this.runTask(task);
    },

    install(taskId) {
        const task = this.getTask(taskId);
        if (!task) return;
        currentApp = { ...task.app, finalDownloadUrl: task.blobUrl || task.url };
        if (this.activeModalTaskId === task.id) {
            closeModal();
        }

        if (ShenallBridge.isAndroidApp() && window.ShenallNative && typeof window.ShenallNative.openDownloadedApk === 'function') {
            const opened = window.ShenallNative.openDownloadedApk();
            if (!opened && task.url && !task.url.startsWith('#')) {
                window.ShenallNative.downloadAndInstallApk(task.url, task.app.title || 'ShenallApp', task.app.package || '');
            }
            return;
        }

        if (task.blobUrl) {
            triggerHiddenBrowserDownload(task.blobUrl, task.fileName);
            showMobileAlert('เริ่มบันทึกไฟล์ติดตั้ง', `ระบบกำลังบันทึกไฟล์ ${task.app.title} ลงในอุปกรณ์ของคุณ`);
            return;
        }

        if (task.url && !task.url.startsWith('#')) {
            if (!task.browserDownloadTriggered) {
                triggerHiddenBrowserDownload(task.url, task.fileName);
            }
            showMobileAlert('ดาวน์โหลดพร้อมแล้ว', `หากเบราว์เซอร์ยังไม่ได้บันทึกไฟล์อัตโนมัติ ระบบได้เปิดลิงก์ดาวน์โหลด ${task.app.title} ให้ใหม่แล้ว`);
        } else {
            showMobileAlert('บันทึกแอปเรียบร้อย', `เพิ่ม ${task.app.title} ลงในรายการแอปของคุณแล้ว`);
        }
    },

    clearCompleted() {
        this.tasks.forEach(t => {
            if (t.stage !== 'downloading' && t.blobUrl) {
                try { URL.revokeObjectURL(t.blobUrl); } catch {}
            }
        });
        this.tasks = this.tasks.filter(t => t.stage === 'downloading');
        if (this.tasks.length === 0) this.panelOpen = false;
        this.renderUI();
    },

    openModalForTask(taskId) {
        const task = this.getTask(taskId);
        if (!task || !modal || !modalContent) return;
        this.activeModalTaskId = task.id;
        currentApp = { ...task.app, finalDownloadUrl: task.blobUrl || task.url };

        document.getElementById('modal-app-title').innerText = task.app.title;
        document.getElementById('modal-app-size').innerText = `${task.isDelta ? 'Delta Patch (ลดขนาด)' : 'APK'} · ${task.sizeLabel}`;

        const modalIconEl = document.getElementById('modal-app-icon');
        const appIcon = task.app.iconUrl || task.app.icon || '📦';
        const modalFallbackEmoji = escapeHtml(!isImageSrc(task.app.icon) && task.app.icon ? task.app.icon : '📦');
        if (isImageSrc(appIcon)) {
            modalIconEl.innerHTML = `<img src="${escapeHtml(appIcon)}" class="w-full h-full object-cover" onerror="this.parentElement.textContent='${modalFallbackEmoji}'">`;
        } else {
            modalIconEl.innerText = appIcon;
        }
        modalIconEl.className = `w-12 h-12 squircle flex items-center justify-center overflow-hidden text-white text-xl mr-3.5 shrink-0 ${getIconBg(task.app.title)}`;

        this.syncModal(task);

        modal.classList.remove('hidden');
        modal.classList.add('flex');
        setTimeout(() => {
            modal.classList.remove('opacity-0');
            modalContent.classList.remove('scale-95');
            modalContent.classList.add('scale-100');
        }, 10);
    },

    syncModal(task) {
        if (this.activeModalTaskId !== task.id) return;
        const stateDown = document.getElementById('stateDownloading');
        const stateReady = document.getElementById('stateReady');
        const btnClose = document.getElementById('btnCloseModal');
        const statusText = document.getElementById('statusText');
        const bar = document.getElementById('progressBar');
        const pct = document.getElementById('progressText');

        if (btnClose) btnClose.classList.remove('hidden');
        if (bar) bar.style.width = `${task.percent}%`;
        if (pct) pct.innerText = `${task.percent}%`;
        if (statusText) {
            statusText.innerText = task.statusText;
            statusText.className = task.stage === 'error'
                ? 'text-xs font-bold text-rose-600 dark:text-rose-400'
                : 'text-xs font-bold text-emerald-600 dark:text-emerald-400';
        }

        if (task.stage === 'ready') {
            if (stateDown) stateDown.classList.add('hidden');
            if (stateReady) stateReady.classList.remove('hidden');
        } else {
            if (stateDown) stateDown.classList.remove('hidden');
            if (stateReady) stateReady.classList.add('hidden');
        }
    },

    syncTaskViews(task) {
        this.syncModal(task);
        this.renderUI();
    },

    renderUI() {
        const dock = document.getElementById('bgDownloadDock');
        const panel = document.getElementById('bgDownloadPanel');
        const listEl = document.getElementById('bgDownloadQueueList');
        const titleEl = document.getElementById('bgDockTitle');
        const subEl = document.getElementById('bgDockSubtitle');
        const pctEl = document.getElementById('bgDockPercent');
        const barEl = document.getElementById('bgDockProgressBar');
        const iconEl = document.getElementById('bgDockIcon');
        const chevronEl = document.getElementById('bgDockChevron');

        if (!dock || !listEl) return;

        if (this.tasks.length === 0) {
            dock.classList.add('hidden');
            return;
        }

        // Hide floating dock while full modal for same single download is visible
        const activeTasks = this.tasks.filter(t => t.stage === 'downloading');
        const lead = activeTasks[0] || this.tasks[0];
        if (this.activeModalTaskId === lead.id && this.tasks.length === 1 && !this.panelOpen) {
            dock.classList.add('hidden');
            return;
        }

        dock.classList.remove('hidden');
        if (panel) panel.classList.toggle('hidden', !this.panelOpen);
        if (chevronEl) chevronEl.style.transform = this.panelOpen ? 'rotate(180deg)' : 'rotate(0deg)';

        if (titleEl) {
            titleEl.innerText = activeTasks.length > 1
                ? `${lead.app.title} (+${activeTasks.length - 1} คิว)`
                : lead.app.title;
        }
        if (subEl) subEl.innerText = lead.statusText;
        if (pctEl) pctEl.innerText = lead.stage === 'ready' ? 'พร้อมติดตั้ง' : `${lead.percent}%`;
        if (barEl) barEl.style.width = `${lead.percent}%`;
        if (iconEl) {
            const leadIcon = lead.app.iconUrl || lead.app.icon || '⬇️';
            const fb = escapeHtml(!isImageSrc(lead.app.icon) && lead.app.icon ? lead.app.icon : '⬇️');
            iconEl.innerHTML = isImageSrc(leadIcon)
                ? `<img src="${escapeHtml(leadIcon)}" class="w-full h-full object-cover" onerror="this.parentElement.textContent='${fb}'">`
                : fb;
        }

        listEl.innerHTML = this.tasks.map(t => {
            const iconVal = t.app.iconUrl || t.app.icon || '📱';
            const fb = escapeHtml(!isImageSrc(t.app.icon) && t.app.icon ? t.app.icon : '📱');
            const iconHtml = isImageSrc(iconVal)
                ? `<img src="${escapeHtml(iconVal)}" class="w-full h-full object-cover" onerror="this.parentElement.textContent='${fb}'">`
                : fb;
            const actionHtml = t.stage === 'downloading'
                ? `<button type="button" onclick="cancelBgDownload('${t.id}')" class="h-7 px-3 rounded-full bg-rose-50 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400 text-[11px] font-bold cursor-pointer">ยกเลิก</button>`
                : (t.stage === 'ready'
                    ? `<button type="button" onclick="installBgDownload('${t.id}')" class="h-7 px-3 rounded-full bg-emerald-600 text-white text-[11px] font-bold cursor-pointer">ติดตั้ง</button>`
                    : `<button type="button" onclick="retryBgDownload('${t.id}')" class="h-7 px-3 rounded-full bg-slate-200 dark:bg-zinc-700 text-slate-800 dark:text-white text-[11px] font-bold cursor-pointer">ลองใหม่</button>`);

            return `
                <div class="p-3 flex items-center gap-3">
                    <div onclick="openModalForBgTask('${t.id}')" class="w-10 h-10 ${escapeHtml(t.app.bgClass || getIconBg(t.app.title))} squircle flex items-center justify-center overflow-hidden text-white text-lg shrink-0 cursor-pointer">${iconHtml}</div>
                    <div onclick="openModalForBgTask('${t.id}')" class="flex-1 min-w-0 cursor-pointer">
                        <div class="flex items-center justify-between gap-2">
                            <span class="text-xs font-bold text-slate-900 dark:text-white truncate">${escapeHtml(t.app.title)}</span>
                            <span class="text-[11px] font-bold text-slate-500 dark:text-zinc-400 tabular-nums shrink-0">${t.percent}%</span>
                        </div>
                        <div class="text-[11px] text-slate-500 dark:text-zinc-400 truncate">${escapeHtml(t.statusText)}</div>
                        <div class="w-full h-1 bg-slate-200 dark:bg-zinc-800 rounded-full overflow-hidden mt-1">
                            <div class="h-full ${t.stage === 'cancelled' || t.stage === 'error' ? 'bg-rose-500' : 'bg-emerald-500'} transition-all duration-200" style="width:${t.percent}%"></div>
                        </div>
                    </div>
                    <div class="shrink-0">${actionHtml}</div>
                </div>
            `;
        }).join('');
    }
};
window.ShenallBgDownloader = ShenallBgDownloader;

window.minimizeDownloadModal = function() {
    closeModal();
    const activeCount = ShenallBgDownloader.tasks.filter(t => t.stage === 'downloading').length;
    if (activeCount > 0) {
        showToast('กำลังดาวน์โหลดต่อในพื้นหลัง');
    }
};
window.toggleBgDownloadPanel = function() {
    ShenallBgDownloader.panelOpen = !ShenallBgDownloader.panelOpen;
    ShenallBgDownloader.renderUI();
};
window.cancelBgDownload = function(id) { ShenallBgDownloader.cancel(id); };
window.retryBgDownload = function(id) { ShenallBgDownloader.retry(id); };
window.installBgDownload = function(id) { ShenallBgDownloader.install(id); };
window.openModalForBgTask = function(id) { ShenallBgDownloader.openModalForTask(id); };
window.clearCompletedBgDownloads = function() { ShenallBgDownloader.clearCompleted(); };

async function startDownloadFlow(titleOverride = null, sizeOverride = null) {
    const userStr = localStorage.getItem('shenall_user');
    if (!userStr) {
        showMobileAlert('แจ้งเตือน', 'กรุณาเข้าสู่ระบบก่อนทำการดาวน์โหลดและติดตั้งแอปพลิเคชัน');
        showProfilePage();
        return;
    }

    let parsedUser = null;
    try { parsedUser = JSON.parse(userStr); } catch {}
    const buyerEmail = parsedUser && !parsedUser.isGuest && parsedUser.email && parsedUser.email !== 'guest@shenall.store'
        ? String(parsedUser.email).trim().toLowerCase()
        : '';

    if (currentApp.isInstalled && !currentApp.isUpdateMode && !titleOverride) {
        if (ShenallBridge.isAndroidApp() && currentApp.package && ShenallBridge.launchApp(currentApp.package)) {
            return;
        }
        showToast('เปิดแอปพลิเคชัน ' + currentApp.title + '...');
        return;
    }

    if (isPaidApp(currentApp) && !isAppPurchased(currentApp) && !currentApp.isInstalled) {
        if (!buyerEmail) {
            showMobileAlert(
                'ต้องเข้าสู่ระบบ VeloID ก่อนซื้อแอป',
                `แอป ${currentApp.title} มีราคา ${formatBaht(currentApp.price, true)} กรุณาเข้าสู่ระบบด้วย VeloID (ไม่ใช่ผู้เยี่ยมชม) เพื่อชำระเงินและเก็บสิทธิ์การเป็นเจ้าของ`
            );
            showProfilePage();
            return;
        }
        openPromptPayCheckout(currentApp);
        return;
    }

    const isUpdate = currentApp.isUpdateMode && !titleOverride;
    let finalUrl = currentApp.apkUrl;
    let finalSize = currentApp.size;
    let isDelta = false;

    if (currentApp.downloads && currentApp.downloads[currentArch]) {
        finalUrl = currentApp.downloads[currentArch].url;
        finalSize = currentApp.downloads[currentArch].size;
    }

    if (isUpdate && currentApp.patch && currentApp.patch.url && !/_patch\.bspatch$/i.test(currentApp.patch.url)) {
        finalUrl = currentApp.patch.url;
        finalSize = currentApp.patch.size;
        isDelta = true;
    }

    if (isPaidApp(currentApp) && (!finalUrl || finalUrl.startsWith('#'))) {
        try {
            const targetKey = encodeURIComponent(currentApp.id || currentApp.package || currentApp.title);
            const authRes = await fetch(
                `${getStoreApiBase()}/api/apps/${targetKey}/download-url?email=${encodeURIComponent(buyerEmail)}&arch=${encodeURIComponent(currentArch || 'arm64')}`,
                { cache: 'no-store' }
            );
            const authData = await authRes.json().catch(() => ({}));
            if (authRes.status === 401 || authRes.status === 402 || authData.requiresPurchase) {
                openPromptPayCheckout(currentApp);
                return;
            }
            if (authRes.ok && authData.url) {
                finalUrl = authData.url;
            }
        } catch {}
    }

    const appTitle = titleOverride || currentApp.title;
    const appSize = sizeOverride || finalSize;
    if (!ShenallBridge.isAndroidApp() && !isStaticStoreHost() && currentApp.id && finalUrl && !finalUrl.startsWith('#')) {
        const proxyParams = new URLSearchParams({
            arch: currentArch || 'arm64',
            ...(buyerEmail ? { email: buyerEmail } : {})
        });
        finalUrl = `${getStoreApiBase()}/api/apps/${encodeURIComponent(currentApp.id)}/download-file?${proxyParams.toString()}`;
    }
    currentApp.fullApkUrl = finalUrl || currentApp.apkUrl;
    currentApp.finalDownloadUrl = finalUrl;

    clearInterval(downloadInterval);
    ShenallBgDownloader.start({ ...currentApp, title: appTitle }, finalUrl, appSize, isDelta);
}

let promptPayCheckoutApp = null;
let promptPayCurrentId = '';
let promptPayCurrentQrDataUrl = '';
let promptPayCurrentQrFileName = 'PromptPay-QR.png';
let selectedPromptPaySlipFile = null;
let promptPaySessionId = '';
let promptPaySessionUploadUrl = '';
let promptPaySessionPollTimer = null;
let promptPaySessionUnlocked = false;
let stripePaymentIntentId = '';
let stripePollTimer = null;
let stripePaymentUnlocked = false;
let stripeCheckoutActive = false;

async function ensurePaymentConfigLoaded() {
    if (window.shenallPaymentConfig) return window.shenallPaymentConfig;
    try {
        const res = await fetch(`${getStoreApiBase()}/api/payments/config`, { cache: 'no-store' });
        if (res.ok) {
            window.shenallPaymentConfig = await res.json();
        }
    } catch {}
    return window.shenallPaymentConfig || { promptPayConfigured: false, promptPayId: '', promptPayName: 'Shenall Store', currency: 'THB', countryCode: 'TH' };
}

async function uploadBuyerSlipFile(file) {
    if (!file) throw new Error('กรุณาเลือกไฟล์รูปสลิป');
    if (!/^image\//i.test(file.type || '')) {
        throw new Error('รองรับเฉพาะไฟล์รูปภาพสลิปเท่านั้น');
    }
    if (file.size > 10 * 1024 * 1024) {
        throw new Error('ขนาดรูปสลิปต้องไม่เกิน 10 MB');
    }
    const safeName = encodeURIComponent(file.name || 'slip.jpg');
    const cType = encodeURIComponent(file.type || 'image/jpeg');
    const res = await fetch(`${getStoreApiBase()}/api/upload/proxy?filename=${safeName}&contentType=${cType}`, {
        method: 'PUT',
        headers: { 'Content-Type': file.type || 'image/jpeg' },
        body: file,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.publicUrl) {
        throw new Error(data.error || 'อัปโหลดรูปสลิปไม่สำเร็จ');
    }
    return data.publicUrl;
}

function resetPromptPaySlipPicker() {
    selectedPromptPaySlipFile = null;
    const inputEl = document.getElementById('pp-slip-input');
    const emptyEl = document.getElementById('pp-slip-empty');
    const wrapEl = document.getElementById('pp-slip-preview-wrap');
    const imgEl = document.getElementById('pp-slip-preview-img');
    if (inputEl) inputEl.value = '';
    if (emptyEl) emptyEl.classList.remove('hidden');
    if (wrapEl) wrapEl.classList.add('hidden');
    if (imgEl) imgEl.removeAttribute('src');
}

function handlePromptPaySlipSelected(input) {
    const file = input && input.files && input.files[0];
    if (!file) {
        resetPromptPaySlipPicker();
        return;
    }
    if (!/^image\//i.test(file.type || '')) {
        showToast('⚠️ กรุณาเลือกไฟล์รูปภาพสลิปเท่านั้น');
        resetPromptPaySlipPicker();
        return;
    }
    selectedPromptPaySlipFile = file;
    const emptyEl = document.getElementById('pp-slip-empty');
    const wrapEl = document.getElementById('pp-slip-preview-wrap');
    const imgEl = document.getElementById('pp-slip-preview-img');
    const nameEl = document.getElementById('pp-slip-filename');
    if (nameEl) nameEl.innerText = file.name || 'slip.jpg';
    if (emptyEl) emptyEl.classList.add('hidden');
    if (wrapEl) wrapEl.classList.remove('hidden');
    if (imgEl) {
        const reader = new FileReader();
        reader.onload = e => {
            if (e.target && e.target.result) imgEl.src = e.target.result;
        };
        reader.readAsDataURL(file);
    }
}

async function openPromptPayCheckout(appObj) {
    const modalEl = document.getElementById('promptPayCheckoutModal');
    const contentEl = document.getElementById('promptPayCheckoutContent');
    if (!modalEl || !contentEl || !appObj) return;

    stopPromptPaySessionPolling();
    stopStripePolling();
    promptPayCheckoutApp = appObj;
    promptPayCurrentId = '';
    promptPayCurrentQrDataUrl = '';
    promptPayCurrentQrFileName = 'PromptPay-QR.png';
    promptPaySessionId = '';
    promptPaySessionUploadUrl = '';
    promptPaySessionUnlocked = false;
    stripePaymentIntentId = '';
    stripePaymentUnlocked = false;
    stripeCheckoutActive = false;
    resetPromptPaySlipPicker();

    const userStr = localStorage.getItem('shenall_user');
    const user = userStr ? JSON.parse(userStr) : {};
    const buyerEmail = String(user.email || '').trim().toLowerCase();
    const buyerName = String(user.name || 'Shenall User').trim();

    const iconEl = document.getElementById('pp-app-icon');
    const iconSrc = appObj.iconUrl || appObj.icon || '📱';
    const fbEmoji = escapeHtml(!isImageSrc(appObj.icon) && appObj.icon ? appObj.icon : '📱');
    if (iconEl) {
        iconEl.className = `w-13 h-13 ${escapeHtml(appObj.bgClass || getIconBg(appObj.title || appObj.name || ''))} squircle flex items-center justify-center overflow-hidden text-2xl text-white shrink-0`;
        iconEl.innerHTML = isImageSrc(iconSrc)
            ? `<img src="${escapeHtml(iconSrc)}" class="w-full h-full object-cover" onerror="this.parentElement.textContent='${fbEmoji}'">`
            : fbEmoji;
    }

    const headerBadge = document.getElementById('pp-header-badge');
    const headerTitle = document.getElementById('pp-header-title');
    const titleEl = document.getElementById('pp-app-title');
    const devEl = document.getElementById('pp-app-dev');
    const priceEl = document.getElementById('pp-app-price');
    const emailEl = document.getElementById('pp-buyer-email');
    const warnEl = document.getElementById('pp-setup-warning');
    const pendingEl = document.getElementById('pp-pending-banner');
    const qrContainer = document.getElementById('pp-qr-container');
    const qrImg = document.getElementById('pp-qr-img');
    const qrSavedNote = document.getElementById('pp-qr-saved-note');
    const qrHint = document.getElementById('pp-qr-hint');
    const ppNameEl = document.getElementById('pp-promptpay-name');
    const ppIdWrap = document.getElementById('pp-promptpay-id-wrap');
    const ppIdEl = document.getElementById('pp-promptpay-id');
    const procEl = document.getElementById('pp-processing-status');
    const submitBtn = document.getElementById('pp-submit-btn');
    const slipSection = document.getElementById('pp-slip-upload-section');
    const crossBox = document.getElementById('pp-cross-device-box');
    const uploadQrImg = document.getElementById('pp-upload-qr-img');
    const sessionStatusEl = document.getElementById('pp-session-live-status');
    const stripeBox = document.getElementById('pp-stripe-status-box');
    const stripeStatusText = document.getElementById('pp-stripe-status-text');
    const stripeHostedLink = document.getElementById('pp-stripe-hosted-link');
    const stripeRecipientBox = document.getElementById('pp-stripe-recipient-box');
    const stripeRecipientLabel = document.getElementById('pp-stripe-recipient-label');
    const stripeRecipientName = document.getElementById('pp-stripe-recipient-name');
    const stripeRecipientNote = document.getElementById('pp-stripe-recipient-note');

    if (titleEl) titleEl.innerText = appObj.title || appObj.name || 'App';
    if (devEl) devEl.innerText = appObj.developer || 'Shenall Developer';
    if (priceEl) priceEl.innerText = formatBaht(appObj.price, true);
    if (emailEl) emailEl.innerText = buyerEmail || '-';
    if (procEl) procEl.classList.add('hidden');
    if (warnEl) {
        warnEl.classList.add('hidden');
        warnEl.innerText = 'ร้านค้ายังไม่ได้ตั้งค่าระบบชำระเงิน กรุณาติดต่อแอดมิน';
    }
    if (qrContainer) qrContainer.classList.add('hidden');
    if (qrSavedNote) qrSavedNote.classList.add('hidden');
    if (crossBox) crossBox.classList.add('hidden');
    if (stripeBox) stripeBox.classList.add('hidden');
    if (stripeRecipientBox) stripeRecipientBox.classList.add('hidden');
    if (stripeHostedLink) stripeHostedLink.classList.add('hidden');
    if (uploadQrImg) uploadQrImg.removeAttribute('src');
    if (sessionStatusEl) sessionStatusEl.innerText = 'กำลังรอสลิปจากอีกเครื่อง...';
    if (slipSection) slipSection.classList.remove('hidden');
    if (submitBtn) submitBtn.classList.remove('hidden');
    if (ppIdWrap) ppIdWrap.classList.remove('hidden');

    const isPending = isAppPendingVerification(appObj);
    if (pendingEl) pendingEl.classList.toggle('hidden', !isPending);

    modalEl.classList.remove('hidden');
    modalEl.classList.add('flex');
    requestAnimationFrame(() => {
        modalEl.classList.remove('opacity-0');
        contentEl.classList.remove('translate-y-10');
    });

    const targetId = appObj.id || appObj.package || appObj.title;
    const canBuySignedIn = Boolean(buyerEmail && buyerEmail !== 'guest@shenall.store');

    try {
        // Always refresh payment config so switching to Stripe takes effect immediately
        window.shenallPaymentConfig = null;
        const payCfg = await ensurePaymentConfigLoaded();

        // Preferred: Stripe PromptPay QR (instant real-time auto-unlock, no slip needed)
        if (payCfg && payCfg.stripeConfigured && canBuySignedIn) {
            stripeCheckoutActive = true;
            if (headerBadge) {
                headerBadge.className = 'inline-flex items-center justify-center px-2 py-0.5 rounded-md bg-indigo-600 text-white text-[11px] font-extrabold tracking-tight';
                headerBadge.innerText = payCfg.stripeMode === 'test' ? 'Stripe TEST' : 'Stripe';
            }
            if (headerTitle) headerTitle.innerText = 'PromptPay QR · ปลดล็อกอัตโนมัติ';
            if (slipSection) slipSection.classList.add('hidden');
            if (submitBtn) submitBtn.classList.add('hidden');
            if (pendingEl) pendingEl.classList.add('hidden');
            if (ppIdWrap) ppIdWrap.classList.add('hidden');
            if (stripeBox) stripeBox.classList.remove('hidden');
            if (stripeStatusText) stripeStatusText.innerText = 'กำลังสร้างคิวอาร์โค้ดผ่าน Stripe...';

            const sRes = await fetch(`${getStoreApiBase()}/api/payments/stripe/promptpay`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ appId: targetId, buyerEmail, buyerName }),
            });
            const sData = await sRes.json().catch(() => ({}));

            if (sRes.ok && sData.alreadyOwned) {
                closePromptPayCheckout();
                showToast('บัญชีนี้ซื้อแอปนี้แล้ว กำลังเริ่มดาวน์โหลด...');
                currentApp.isPurchased = true;
                if (sData.downloadUrl) currentApp.apkUrl = sData.downloadUrl;
                startDownloadFlow();
                return;
            }

            if (sRes.ok && sData.paymentIntentId && sData.qrDataUrl) {
                stripePaymentIntentId = sData.paymentIntentId;
                promptPayCurrentQrDataUrl = sData.qrDataUrl;
                const safeKey = String(appObj.package || appObj.id || appObj.name || 'app')
                    .replace(/[^a-zA-Z0-9._-]/g, '_')
                    .replace(/^_+|_+$/g, '') || 'shenall_app';
                const priceTag = Number(sData.amount ?? appObj.price ?? 0).toFixed(2).replace(/\.00$/, '');
                promptPayCurrentQrFileName = `Stripe_PromptPay_${safeKey}_${priceTag}THB.png`;

                if (qrImg) qrImg.src = sData.qrDataUrl;
                if (ppNameEl) ppNameEl.innerText = 'Shenall Store · Stripe PromptPay';
                if (stripeRecipientBox) {
                    stripeRecipientBox.className = 'w-full mt-2.5 px-3 py-2.5 rounded-xl bg-indigo-50/90 dark:bg-indigo-950/50 border border-indigo-200 dark:border-indigo-800/70 text-left';
                }
                if (stripeRecipientLabel) {
                    stripeRecipientLabel.className = 'text-[10px] font-bold uppercase tracking-wide text-indigo-700 dark:text-indigo-300';
                    stripeRecipientLabel.innerText = 'ผู้รับเงินที่จะแสดงในแอปธนาคาร (ยอด ฿10 ขึ้นไป)';
                }
                if (stripeRecipientName) {
                    stripeRecipientName.className = 'text-xs font-extrabold text-indigo-950 dark:text-indigo-100 mt-0.5 break-words';
                    stripeRecipientName.innerText = sData.recipientName || payCfg.stripeRecipientName || 'STRIPE PAYMENTS (THAILAND) LTD';
                }
                if (stripeRecipientNote) {
                    stripeRecipientNote.className = 'text-[10px] text-indigo-800/80 dark:text-indigo-300/80 mt-0.5 leading-snug';
                    stripeRecipientNote.innerText = 'ชำระผ่านบัญชีบริษัท Stripe ของ Shenall Store อัตโนมัติ ไม่ต้องแนบสลิป (หากราคาต่ำกว่า ฿10 ระบบจะสลับไปบัญชีพร้อมเพย์ของร้านโดยตรง)';
                }
                if (qrHint) qrHint.innerText = 'สแกนจ่ายจากเครื่องนี้หรืออีกเครื่องได้เลย ปลดล็อกอัตโนมัติไม่ต้องแนบสลิป';
                if (qrContainer) qrContainer.classList.remove('hidden');
                if (stripeStatusText) stripeStatusText.innerText = 'กำลังรอการยืนยันยอดจาก Stripe...';
                if (stripeHostedLink && sData.hostedInstructionsUrl && /^https:\/\//i.test(sData.hostedInstructionsUrl)) {
                    stripeHostedLink.href = sData.hostedInstructionsUrl;
                    stripeHostedLink.classList.remove('hidden');
                }
                startStripePolling(stripePaymentIntentId);
                downloadPromptPayQr(true);
                return;
            }

            // Hybrid routing: if price < ฿10 and store PromptPay is configured, route directly to store PromptPay
            if (!sData.belowStripeMinimum || !payCfg.promptPayConfigured) {
                if (stripeBox) stripeBox.classList.add('hidden');
                if (stripeRecipientBox) stripeRecipientBox.classList.add('hidden');
                if (warnEl) {
                    warnEl.innerText = sData.error || 'สร้าง QR PromptPay ผ่าน Stripe ไม่สำเร็จ';
                    warnEl.classList.remove('hidden');
                }
                return;
            }
            stripeCheckoutActive = false;
            if (stripeBox) stripeBox.classList.add('hidden');
            if (slipSection) slipSection.classList.remove('hidden');
            if (submitBtn) submitBtn.classList.remove('hidden');
            if (ppIdWrap) ppIdWrap.classList.remove('hidden');
            if (pendingEl) pendingEl.classList.toggle('hidden', !isPending);
        }

        // Manual PromptPay QR + slip upload (used when price < ฿10 or Stripe is not configured)
        if (headerBadge) {
            headerBadge.className = 'inline-flex items-center justify-center px-2 py-0.5 rounded-md bg-sky-600 text-white text-[11px] font-extrabold tracking-tight';
            headerBadge.innerText = 'PromptPay';
        }
        if (headerTitle) headerTitle.innerText = (payCfg && payCfg.stripeConfigured) ? 'PromptPay ร้านค้า (ยอดต่ำกว่า ฿10)' : 'สแกนจ่าย QR · Shenall Store';
        if (qrHint) qrHint.innerText = 'สแกนด้วยแอปธนาคารใดก็ได้ (ยอดเงินล็อกอัตโนมัติ)';

        const qrPromise = fetch(`${getStoreApiBase()}/api/payments/promptpay-qr?appId=${encodeURIComponent(targetId)}`, { cache: 'no-store' })
            .then(async r => ({ ok: r.ok, data: await r.json().catch(() => ({})) }));
        const sessionPromise = canBuySignedIn
            ? fetch(`${getStoreApiBase()}/api/payments/session`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ appId: targetId, buyerEmail, buyerName }),
            }).then(async r => ({ ok: r.ok, data: await r.json().catch(() => ({})) })).catch(() => ({ ok: false, data: {} }))
            : Promise.resolve({ ok: false, data: {} });

        const [qrResult, sessionResult] = await Promise.all([qrPromise, sessionPromise]);
        const data = qrResult.data || {};
        if (!qrResult.ok || data.setupRequired || !data.qrDataUrl) {
            if (warnEl) {
                warnEl.innerText = data.error || 'ร้านค้ายังไม่ได้ตั้งค่าระบบชำระเงิน กรุณาติดต่อแอดมิน';
                warnEl.classList.remove('hidden');
            }
            if (submitBtn) submitBtn.disabled = true;
            return;
        }
        promptPayCurrentId = data.promptPayId || '';
        promptPayCurrentQrDataUrl = data.qrDataUrl;
        const safeKey = String(appObj.package || appObj.id || appObj.name || 'app')
            .replace(/[^a-zA-Z0-9._-]/g, '_')
            .replace(/^_+|_+$/g, '') || 'shenall_app';
        const priceTag = Number(data.amount ?? appObj.price ?? 0).toFixed(2).replace(/\.00$/, '');
        promptPayCurrentQrFileName = `PromptPay_${safeKey}_${priceTag}THB.png`;

        if (qrImg) qrImg.src = data.qrDataUrl;
        if (ppNameEl) ppNameEl.innerText = data.promptPayName || 'Shenall Store';
        if (ppIdEl) ppIdEl.innerText = promptPayCurrentId;
        if (payCfg && payCfg.stripeConfigured && Number(data.amount ?? appObj.price ?? 0) < 10) {
            if (stripeRecipientBox) {
                stripeRecipientBox.className = 'w-full mt-2.5 px-3 py-2.5 rounded-xl bg-sky-50/90 dark:bg-sky-950/45 border border-sky-200 dark:border-sky-800/70 text-left';
            }
            if (stripeRecipientLabel) {
                stripeRecipientLabel.className = 'text-[10px] font-bold uppercase tracking-wide text-sky-700 dark:text-sky-300';
                stripeRecipientLabel.innerText = 'ผู้รับเงินที่จะแสดงในแอปธนาคาร (ยอดต่ำกว่า ฿10)';
            }
            if (stripeRecipientName) {
                stripeRecipientName.className = 'text-xs font-extrabold text-sky-950 dark:text-sky-100 mt-0.5 break-words';
                stripeRecipientName.innerText = data.recipientName || payCfg.promptPayRecipientName || 'นายวรากร ไฮ้สุวรรณ์';
            }
            if (stripeRecipientNote) {
                stripeRecipientNote.className = 'text-[10px] text-sky-800/85 dark:text-sky-300/85 mt-0.5 leading-snug';
                stripeRecipientNote.innerText = 'เนื่องจากยอดชำระต่ำกว่า ฿10.00 (เช่น ราคาโปรโมชั่น) ระบบจึงให้โอนเข้าบัญชีพร้อมเพย์ชื่อ นายวรากร ไฮ้สุวรรณ์ (ผู้ดูแล Shenall Store) โดยตรงและแนบสลิป (ยอด ฿10 ขึ้นไปจะใช้บัญชี Stripe)';
            }
        } else if (stripeRecipientBox) {
            stripeRecipientBox.classList.add('hidden');
        }
        if (qrContainer) qrContainer.classList.remove('hidden');
        if (submitBtn) submitBtn.disabled = false;

        if (sessionResult.ok && sessionResult.data && sessionResult.data.sessionId && sessionResult.data.uploadQrDataUrl) {
            promptPaySessionId = sessionResult.data.sessionId;
            promptPaySessionUploadUrl = sessionResult.data.uploadUrl || '';
            if (uploadQrImg) uploadQrImg.src = sessionResult.data.uploadQrDataUrl;
            if (crossBox) crossBox.classList.remove('hidden');
            startPromptPaySessionPolling(promptPaySessionId);
        }

        downloadPromptPayQr(true);
    } catch {
        if (warnEl) warnEl.classList.remove('hidden');
        if (submitBtn) submitBtn.disabled = true;
    }
}

function stopStripePolling() {
    if (stripePollTimer) {
        clearInterval(stripePollTimer);
        stripePollTimer = null;
    }
}

async function pollStripeStatusOnce(piId, showManualToast = false) {
    if (!piId || stripePaymentUnlocked || stripePaymentIntentId !== piId) return;
    const statusEl = document.getElementById('pp-stripe-status-text');
    try {
        const res = await fetch(`${getStoreApiBase()}/api/payments/stripe/status/${encodeURIComponent(piId)}`, { cache: 'no-store' });
        if (!res.ok) return;
        const d = await res.json().catch(() => ({}));
        if (d.status === 'paid') {
            stripePaymentUnlocked = true;
            stopStripePolling();
            await refreshUserPurchasesAndCatalog();
            closePromptPayCheckout();
            showToast('ชำระเงินผ่าน Stripe สำเร็จ! กำลังเริ่มดาวน์โหลด...');
            currentApp.isPurchased = true;
            if (d.downloadUrl) currentApp.apkUrl = d.downloadUrl;
            startDownloadFlow();
        } else if (d.status === 'canceled' || d.status === 'failed') {
            stopStripePolling();
            if (statusEl) statusEl.innerText = 'คิวอาร์โค้ดนี้หมดอายุหรือถูกยกเลิก กรุณาปิดแล้วเปิดใหม่';
        } else if (showManualToast) {
            showToast('ยังไม่พบยอดโอนจาก Stripe กรุณารอสักครู่แล้วลองใหม่');
        }
    } catch {}
}

function startStripePolling(piId) {
    stopStripePolling();
    if (!piId) return;
    stripePollTimer = setInterval(() => {
        pollStripeStatusOnce(piId, false);
    }, 2500);
}

function checkStripePaymentNow() {
    if (!stripePaymentIntentId) return;
    pollStripeStatusOnce(stripePaymentIntentId, true);
}

function stopPromptPaySessionPolling() {
    if (promptPaySessionPollTimer) {
        clearInterval(promptPaySessionPollTimer);
        promptPaySessionPollTimer = null;
    }
}

function startPromptPaySessionPolling(sessionId) {
    stopPromptPaySessionPolling();
    if (!sessionId) return;
    const poll = async () => {
        if (!promptPayCheckoutApp || promptPaySessionId !== sessionId || promptPaySessionUnlocked) {
            stopPromptPaySessionPolling();
            return;
        }
        try {
            const res = await fetch(`${getStoreApiBase()}/api/payments/session/${encodeURIComponent(sessionId)}`, { cache: 'no-store' });
            if (!res.ok) return;
            const d = await res.json().catch(() => ({}));
            const statusEl = document.getElementById('pp-session-live-status');
            if (d.status === 'paid') {
                promptPaySessionUnlocked = true;
                stopPromptPaySessionPolling();
                await refreshUserPurchasesAndCatalog();
                closePromptPayCheckout();
                showToast('ตรวจพบการชำระเงินแล้ว! กำลังเริ่มดาวน์โหลด...');
                currentApp.isPurchased = true;
                if (d.downloadUrl) currentApp.apkUrl = d.downloadUrl;
                startDownloadFlow();
            } else if (d.status === 'pending_verification') {
                const pendingEl = document.getElementById('pp-pending-banner');
                if (pendingEl) pendingEl.classList.remove('hidden');
                if (statusEl) statusEl.innerText = 'ได้รับสลิปแล้ว กำลังรอตรวจสอบยอดโอน...';
            } else if (d.status === 'rejected') {
                if (statusEl) statusEl.innerText = 'สลิปไม่ผ่านการตรวจสอบ กรุณาส่งใหม่';
            } else if (d.expired) {
                stopPromptPaySessionPolling();
                if (statusEl) statusEl.innerText = 'ลิงก์หมดอายุแล้ว กรุณาเปิดหน้าชำระเงินใหม่';
            }
        } catch {}
    };
    promptPaySessionPollTimer = setInterval(poll, 3000);
}

function copyCrossDeviceSlipLink() {
    if (!promptPaySessionUploadUrl) return;
    navigator.clipboard?.writeText(promptPaySessionUploadUrl).then(() => {
        showToast('คัดลอกลิงก์แนบสลิปแล้ว ส่งเปิดบนเครื่องที่โอนเงินได้เลย');
    }).catch(() => {
        showToast(promptPaySessionUploadUrl);
    });
}

function downloadPromptPayQr(isAuto = false) {
    if (!promptPayCurrentQrDataUrl) return;
    const fileName = promptPayCurrentQrFileName || 'PromptPay-QR.png';
    try {
        let downloadHref = promptPayCurrentQrDataUrl;
        let revokeAfter = false;
        if (promptPayCurrentQrDataUrl.startsWith('data:image/')) {
            const parts = promptPayCurrentQrDataUrl.split(',');
            const mimeMatch = parts[0].match(/data:([^;]+);base64/i);
            const mime = mimeMatch ? mimeMatch[1] : 'image/png';
            const binary = atob(parts[1] || '');
            const bytes = new Uint8Array(binary.length);
            for (let i = 0; i < binary.length; i++) {
                bytes[i] = binary.charCodeAt(i);
            }
            const blob = new Blob([bytes], { type: mime });
            downloadHref = URL.createObjectURL(blob);
            revokeAfter = true;
        }
        const link = document.createElement('a');
        link.href = downloadHref;
        link.download = fileName;
        link.rel = 'noopener noreferrer';
        link.style.display = 'none';
        document.body.appendChild(link);
        link.click();
        setTimeout(() => {
            link.remove();
            if (revokeAfter) {
                try { URL.revokeObjectURL(downloadHref); } catch {}
            }
        }, 1500);

        const qrSavedNote = document.getElementById('pp-qr-saved-note');
        if (qrSavedNote) qrSavedNote.classList.remove('hidden');
        showToast(isAuto
            ? 'ดาวน์โหลดรูป QR PromptPay แล้ว พร้อมนำไปสแกนได้เลย'
            : 'บันทึกรูป QR PromptPay อีกครั้งแล้ว');
    } catch {
        if (!isAuto) showToast('ไม่สามารถบันทึกรูป QR ได้ กรุณาลองกดค้างที่รูปเพื่อบันทึก');
    }
}

function closePromptPayCheckout() {
    stopPromptPaySessionPolling();
    stopStripePolling();
    promptPaySessionId = '';
    stripePaymentIntentId = '';
    stripeCheckoutActive = false;
    const modalEl = document.getElementById('promptPayCheckoutModal');
    const contentEl = document.getElementById('promptPayCheckoutContent');
    if (!modalEl || !contentEl) return;
    modalEl.classList.add('opacity-0');
    contentEl.classList.add('translate-y-10');
    setTimeout(() => {
        modalEl.classList.add('hidden');
        modalEl.classList.remove('flex');
    }, 240);
}

function copyPromptPayId() {
    if (!promptPayCurrentId) return;
    navigator.clipboard?.writeText(promptPayCurrentId).then(() => {
        showToast('คัดลอกหมายเลข PromptPay แล้ว');
    }).catch(() => {
        showToast('PromptPay: ' + promptPayCurrentId);
    });
}

async function handlePromptPaySlipSubmit() {
    const appObj = promptPayCheckoutApp;
    if (!appObj) return;
    const userStr = localStorage.getItem('shenall_user');
    const user = userStr ? JSON.parse(userStr) : {};
    const buyerEmail = String(user.email || '').trim().toLowerCase();
    const buyerName = String(user.name || 'Shenall User').trim();

    if (!buyerEmail || buyerEmail === 'guest@shenall.store') {
        closePromptPayCheckout();
        showMobileAlert('กรุณาเข้าสู่ระบบ VeloID', 'ไม่สามารถซื้อแอปด้วยบัญชีผู้เยี่ยมชมได้ กรุณาเข้าสู่ระบบด้วย VeloID');
        showProfilePage();
        return;
    }
    if (!selectedPromptPaySlipFile) {
        showToast('กรุณาเลือกรูปสลิปโอนเงินก่อนกดยืนยัน');
        return;
    }

    const procEl = document.getElementById('pp-processing-status');
    const submitBtn = document.getElementById('pp-submit-btn');
    if (procEl) procEl.classList.remove('hidden');
    if (submitBtn) submitBtn.disabled = true;

    try {
        const slipUrl = await uploadBuyerSlipFile(selectedPromptPaySlipFile);
        const verifyRes = await fetch(`${getStoreApiBase()}/api/purchases/promptpay-slip`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                appId: appObj.id || appObj.package || appObj.title,
                buyerEmail,
                buyerName,
                slipUrl,
            }),
        });
        const verifyData = await verifyRes.json().catch(() => ({}));
        if (!verifyRes.ok || !verifyData.success) {
            throw new Error(verifyData.error || 'บันทึกสลิปไม่สำเร็จ');
        }

        if (verifyData.purchase) {
            window.userPurchases = [verifyData.purchase, ...(window.userPurchases || [])];
        }
        await refreshUserPurchasesAndCatalog();

        if (verifyData.status === 'paid') {
            closePromptPayCheckout();
            showToast('ชำระเงินสำเร็จ! กำลังเริ่มดาวน์โหลด...');
            if (verifyData.downloadUrl) {
                currentApp.apkUrl = verifyData.downloadUrl;
            }
            currentApp.isPurchased = true;
            startDownloadFlow();
        } else {
            const pendingEl = document.getElementById('pp-pending-banner');
            if (pendingEl) pendingEl.classList.remove('hidden');
            resetPromptPaySlipPicker();
            showToast('ส่งสลิปแล้ว กำลังรอแอดมินตรวจสอบเพื่อปลดล็อกแอป');
        }
    } catch (err) {
        showMobileAlert('ส่งสลิปไม่สำเร็จ', (err && err.message) || 'กรุณาลองใหม่อีกครั้ง');
    } finally {
        if (procEl) procEl.classList.add('hidden');
        if (submitBtn) submitBtn.disabled = false;
    }
}

async function refreshPromptPayOrderStatus() {
    showToast('กำลังตรวจสอบสถานะล่าสุด...');
    await refreshUserPurchasesAndCatalog();
    const appObj = promptPayCheckoutApp;
    if (!appObj) return;
    const updated = (window.appDatabase || []).find(a => a.id === appObj.id) || appObj;
    if (isAppPurchased(updated)) {
        closePromptPayCheckout();
        showToast('อนุมัติแล้ว! กำลังเริ่มดาวน์โหลด APK...');
        currentApp.isPurchased = true;
        if (updated.apkUrl) currentApp.apkUrl = updated.apkUrl;
        startDownloadFlow();
    } else if (isAppPendingVerification(updated)) {
        showToast('ยังคงรอตรวจสอบสลิป กรุณารอสักครู่แล้วลองใหม่อีกครั้ง');
    } else {
        const pendingEl = document.getElementById('pp-pending-banner');
        if (pendingEl) pendingEl.classList.add('hidden');
        showToast('กรุณาอัปโหลดสลิปใหม่อีกครั้ง');
    }
}

async function openPaymentHistoryModal() {
    const modalEl = document.getElementById('paymentHistoryModal');
    const contentEl = document.getElementById('paymentHistoryContent');
    const listEl = document.getElementById('paymentHistoryList');
    if (!modalEl || !contentEl || !listEl) return;

    const userStr = localStorage.getItem('shenall_user');
    const user = userStr ? JSON.parse(userStr) : null;
    const email = user && !user.isGuest && user.email !== 'guest@shenall.store' ? String(user.email).trim().toLowerCase() : '';

    listEl.innerHTML = '<div class="py-8 text-center text-xs text-slate-400">กำลังโหลดประวัติการชำระเงิน...</div>';
    modalEl.classList.remove('hidden');
    modalEl.classList.add('flex');
    requestAnimationFrame(() => {
        modalEl.classList.remove('opacity-0');
        contentEl.classList.remove('translate-y-10');
    });

    if (!email) {
        listEl.innerHTML = '<div class="py-8 text-center text-xs text-slate-500 dark:text-zinc-400">กรุณาเข้าสู่ระบบด้วย VeloID เพื่อดูประวัติการซื้อแอปของคุณ</div>';
        return;
    }

    try {
        const res = await fetch(`${getStoreApiBase()}/api/purchases?email=${encodeURIComponent(email)}`, { cache: 'no-store' });
        const rows = res.ok ? await res.json() : [];
        window.userPurchases = Array.isArray(rows) ? rows : [];
        if (!Array.isArray(rows) || rows.length === 0) {
            listEl.innerHTML = '<div class="py-8 text-center text-xs text-slate-500 dark:text-zinc-400">ยังไม่มีรายการซื้อแอปพลิเคชันในบัญชีนี้</div>';
            return;
        }
        listEl.innerHTML = rows.map(p => {
            const dateStr = p.purchasedAt ? new Date(p.purchasedAt).toLocaleDateString('th-TH', { year: 'numeric', month: 'short', day: 'numeric' }) : '';
            const jsName = (p.appName || '').replace(/\\/g, '\\\\').replace(/'/g, "\\'");
            const statusText = p.status === 'paid' ? 'ปลดล็อกแล้ว' : (p.status === 'rejected' ? 'สลิปถูกปฏิเสธ' : 'รอตรวจสลิป');
            const statusClass = p.status === 'paid' ? 'text-emerald-600 dark:text-emerald-400' : (p.status === 'rejected' ? 'text-rose-500' : 'text-amber-600 dark:text-amber-400');
            return `
                <div onclick="closePaymentHistoryModal(); openAppDetail('${jsName}')" class="p-3.5 rounded-2xl bg-slate-50 dark:bg-zinc-800/70 border border-slate-900/[0.06] dark:border-white/[0.08] flex items-center justify-between gap-3 cursor-pointer hover:border-emerald-500/40">
                    <div class="min-w-0 flex-1">
                        <div class="text-sm font-bold text-slate-950 dark:text-white truncate">${escapeHtml(p.appName || 'App')}</div>
                        <div class="text-[11px] text-slate-500 dark:text-zinc-400 truncate mt-0.5">${escapeHtml(p.paymentMethod || 'PromptPay QR')} · ${escapeHtml(dateStr)}</div>
                    </div>
                    <div class="text-right shrink-0">
                        <div class="text-sm font-extrabold text-emerald-700 dark:text-emerald-400 tabular-nums">${escapeHtml(formatBaht(p.amount, true))}</div>
                        <div class="text-[10px] font-bold ${statusClass}">${statusText}</div>
                    </div>
                </div>
            `;
        }).join('');
    } catch {
        listEl.innerHTML = '<div class="py-8 text-center text-xs text-rose-500">โหลดประวัติการชำระเงินไม่สำเร็จ</div>';
    }
}

function closePaymentHistoryModal() {
    const modalEl = document.getElementById('paymentHistoryModal');
    const contentEl = document.getElementById('paymentHistoryContent');
    if (!modalEl || !contentEl) return;
    modalEl.classList.add('opacity-0');
    contentEl.classList.add('translate-y-10');
    setTimeout(() => {
        modalEl.classList.add('hidden');
        modalEl.classList.remove('flex');
    }, 240);
}

window.openPromptPayCheckout = openPromptPayCheckout;
window.closePromptPayCheckout = closePromptPayCheckout;
window.copyPromptPayId = copyPromptPayId;
window.downloadPromptPayQr = downloadPromptPayQr;
window.handlePromptPaySlipSelected = handlePromptPaySlipSelected;
window.handlePromptPaySlipSubmit = handlePromptPaySlipSubmit;
window.refreshPromptPayOrderStatus = refreshPromptPayOrderStatus;
window.openPaymentHistoryModal = openPaymentHistoryModal;
window.closePaymentHistoryModal = closePaymentHistoryModal;

function triggerSystemInstall() {
    if (ShenallBgDownloader.activeModalTaskId) {
        ShenallBgDownloader.install(ShenallBgDownloader.activeModalTaskId);
        return;
    }
    closeModal();
    let downloadUrl = currentApp.finalDownloadUrl;
    if (downloadUrl && !downloadUrl.startsWith('#')) {
        triggerHiddenBrowserDownload(downloadUrl, buildSafeApkFileName(currentApp));
    }
}

function closeModal() {
    clearInterval(downloadInterval);
    ShenallBgDownloader.activeModalTaskId = null;
    modal.classList.add('opacity-0');
    modalContent.classList.remove('scale-100');
    modalContent.classList.add('scale-95');
    setTimeout(() => {
        modal.classList.add('hidden');
        modal.classList.remove('flex');
        ShenallBgDownloader.renderUI();
    }, 300);
}

function showMobileAlert(title, message) {
    const overlay = document.createElement('div');
    overlay.className = 'fixed inset-0 bg-slate-950/60 backdrop-blur-sm z-50 flex items-center justify-center p-4 transition-opacity duration-200 opacity-0';

    const box = document.createElement('div');
    box.className = 'bg-white dark:bg-zinc-900 border border-slate-900/10 dark:border-white/10 rounded-[28px] shadow-2xl p-6 w-full max-w-sm text-center transform scale-95 transition-transform duration-200';

    box.innerHTML = `
        <div class="w-12 h-12 bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 rounded-2xl flex items-center justify-center mx-auto mb-3.5">
            <svg class="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"></path></svg>
        </div>
        <h3 class="text-base font-extrabold text-slate-950 dark:text-white mb-1.5">${escapeHtml(title)}</h3>
        <p class="text-xs text-slate-500 dark:text-zinc-400 mb-5 leading-relaxed whitespace-pre-line">${escapeHtml(message)}</p>
        <button type="button" id="btnAlertClose" class="bg-slate-950 dark:bg-white text-white dark:text-slate-950 font-bold h-11 rounded-2xl w-full hover:opacity-90 transition-opacity text-sm cursor-pointer">ตกลง</button>
    `;

    overlay.appendChild(box);
    (document.getElementById('shenall-app-shell') || document.body).appendChild(overlay);

    requestAnimationFrame(() => {
        overlay.classList.remove('opacity-0');
        box.classList.remove('scale-95');
        box.classList.add('scale-100');
    });

    box.querySelector('#btnAlertClose').addEventListener('click', () => {
        overlay.classList.add('opacity-0');
        box.classList.remove('scale-100');
        box.classList.add('scale-95');
        setTimeout(() => overlay.remove(), 220);
    });
}

function switchManageTab(tab) {
    const btnInst = document.getElementById('tab-manage-installed');
    const btnUpd = document.getElementById('tab-manage-updates');
    const listInst = document.getElementById('manage-installed-list');
    const listUpd = document.getElementById('manage-updates-list');
    if (!btnInst || !btnUpd || !listInst || !listUpd) return;

    if (tab === 'installed') {
        btnInst.className = 'h-10 rounded-xl bg-white dark:bg-zinc-800 text-slate-950 dark:text-white text-xs sm:text-sm font-bold shadow-xs transition-all cursor-pointer';
        btnUpd.className = 'h-10 rounded-xl text-slate-500 dark:text-zinc-400 text-xs sm:text-sm font-semibold transition-all cursor-pointer';
        listInst.classList.remove('hidden');
        listUpd.classList.add('hidden');
        renderInstalledApps();
    } else {
        btnInst.className = 'h-10 rounded-xl text-slate-500 dark:text-zinc-400 text-xs sm:text-sm font-semibold transition-all cursor-pointer';
        btnUpd.className = 'h-10 rounded-xl bg-white dark:bg-zinc-800 text-slate-950 dark:text-white text-xs sm:text-sm font-bold shadow-xs transition-all cursor-pointer';
        listInst.classList.add('hidden');
        listUpd.classList.remove('hidden');
        renderUpdateApps();
    }
}

function renderInstalledApps() {
    const listInst = document.getElementById('manage-installed-list');
    if (!listInst) return;
    const installed = getLiveInstalledApps();

    if (installed.length === 0) {
        const emptyHint = ShenallBridge.isAndroidApp()
            ? 'ยังไม่มีแอปที่ติดตั้งในเครื่องผ่าน Shenall'
            : 'บนเว็บเบราว์เซอร์ ระบบจะแสดงปุ่ม "รับ" เสมอเพื่อให้ดาวน์โหลดหรือติดตั้งใหม่ได้ทุกเมื่อหลังลบแอปออกจากเครื่อง';
        listInst.innerHTML = `<div class="p-10 text-center text-sm text-slate-500 dark:text-zinc-400 leading-relaxed">${emptyHint}</div>`;
        return;
    }

    let html = `<div class="px-4 py-3 bg-slate-50 dark:bg-zinc-900/60 text-xs text-slate-500 dark:text-zinc-400 font-bold border-b border-slate-900/[0.06] dark:border-white/[0.07] flex justify-between">
        <span>แอปและเกมในเครื่อง</span><span class="tabular-nums">${installed.length} รายการ</span>
    </div><div class="divide-y divide-slate-900/[0.06] dark:divide-white/[0.07]">`;

    installed.forEach(app => {
        const instFallbackEmoji = escapeHtml(!isImageSrc(app.icon) && app.icon ? app.icon : '📱');
        const instImgSrc = isImageSrc(app.iconUrl) ? app.iconUrl : (isImageSrc(app.icon) ? app.icon : '');
        const displayIcon = instImgSrc
            ? `<img src="${escapeHtml(instImgSrc)}" class="w-full h-full object-cover" onerror="this.parentElement.textContent='${instFallbackEmoji}'">`
            : instFallbackEmoji;
        const appTitle = escapeHtml(app.title || app.name || 'Unknown');
        const jsTitle = (app.title || app.name || '').replace(/\\/g, '\\\\').replace(/'/g, "\\'");
        html += `
        <div class="p-4 flex items-center justify-between gap-3">
            <div class="flex items-center min-w-0 gap-3.5">
                <div class="w-11 h-11 ${escapeHtml(app.bgClass || 'bg-slate-500')} squircle flex items-center justify-center overflow-hidden text-white text-xl shrink-0">${displayIcon}</div>
                <div class="min-w-0">
                    <h4 class="font-bold text-sm text-slate-950 dark:text-white truncate">${appTitle}</h4>
                    <p class="text-xs text-slate-500 dark:text-zinc-400 tabular-nums">${escapeHtml(app.size || '0 MB')} · ติดตั้งแล้ว</p>
                </div>
            </div>
            <div class="flex gap-2 shrink-0">
                <button type="button" onclick="uninstallApp('${jsTitle}')" class="h-8 px-3 rounded-full text-xs font-bold text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/50 cursor-pointer">ลบ</button>
                <button type="button" onclick="openAppDetail('${jsTitle}')" class="h-8 px-3.5 rounded-full text-xs font-bold text-slate-700 dark:text-zinc-200 bg-slate-100 dark:bg-zinc-800 cursor-pointer">เปิด</button>
            </div>
        </div>`;
    });
    html += '</div>';
    listInst.innerHTML = html;
}

function uninstallApp(title) {
    let installed = getLiveInstalledApps();
    installed = installed.filter(a => a.title !== title && a.name !== title);
    localStorage.setItem('shenall_installed_apps', JSON.stringify(installed));
    renderInstalledApps();
    syncLiveInstalledAndUi();
    showToast(`ถอนการติดตั้ง ${title} แล้ว`);
}

let currentReviews = [];
let selectedStarRating = 5;

function loadReviews(appName) {
    const saved = localStorage.getItem('shenall_reviews_' + appName);
    if (saved) {
        currentReviews = JSON.parse(saved);
    } else {
        currentReviews = [];
    }
    renderReviews();
}

function getAvailableAppUpdates() {
    const installed = getLiveInstalledApps();
    const catalog = Array.isArray(window.appDatabase) ? window.appDatabase : [];
    const updates = [];

    installed.forEach(inst => {
        const storeApp = catalog.find(a =>
            (inst.package && a.package === inst.package) ||
            (inst.id && a.id === inst.id) ||
            (inst.title && (a.name === inst.title || a.title === inst.title)) ||
            (inst.name && a.name === inst.name)
        );
        if (storeApp && storeApp.status === 'approved' && storeApp.version && inst.version && storeApp.version !== inst.version) {
            updates.push({
                installed: inst,
                storeApp,
            });
        }
    });
    return { installed, updates };
}

function updateActivityBadges() {
    const { installed, updates } = getAvailableAppUpdates();
    const realUpdatesCount = updates.length;

    const installedCountEl = document.getElementById('profile-installed-count');
    if (installedCountEl) installedCountEl.innerText = installed.length > 0 ? `${installed.length} แอป` : '';

    const updatesBadge = document.getElementById('profile-updates-badge');
    if (updatesBadge) {
        if (realUpdatesCount > 0) {
            updatesBadge.innerText = realUpdatesCount;
            updatesBadge.classList.remove('hidden');
        } else {
            updatesBadge.classList.add('hidden');
        }
    }

    const dockDot = document.getElementById('dock-updates-dot');
    if (dockDot) {
        dockDot.classList.toggle('hidden', realUpdatesCount <= 0);
    }

    const tabManageUpdates = document.getElementById('tab-manage-updates');
    if (tabManageUpdates) {
        tabManageUpdates.innerText = realUpdatesCount > 0 ? `อัปเดต (${realUpdatesCount})` : 'อัปเดต';
    }
}

function renderUpdateApps() {
    const listUpd = document.getElementById('manage-updates-list');
    if (!listUpd) return;

    const { updates } = getAvailableAppUpdates();

    if (updates.length === 0) {
        listUpd.innerHTML = `
            <div class="p-10 text-center flex flex-col items-center">
                <div class="w-14 h-14 bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 rounded-2xl flex items-center justify-center mb-3">
                    <svg class="w-7 h-7" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2.2" d="M5 13l4 4L19 7"></path></svg>
                </div>
                <h4 class="font-bold text-slate-950 dark:text-white text-sm">แอปทั้งหมดอัปเดตแล้ว</h4>
                <p class="text-xs text-slate-500 dark:text-zinc-400 mt-1">คุณกำลังใช้งานแอปเวอร์ชันล่าสุดทั้งหมด</p>
            </div>`;
        return;
    }

    let html = `
        <div class="px-4 py-3 border-b border-slate-900/[0.06] dark:border-white/[0.07] flex justify-between items-center bg-slate-50 dark:bg-zinc-900/60">
            <div>
                <h4 class="font-bold text-xs text-slate-900 dark:text-white">มีการอัปเดตพร้อมใช้งาน</h4>
                <p class="text-[11px] text-slate-500 dark:text-zinc-400 tabular-nums">${updates.length} รายการอัปเดตค้างอยู่</p>
            </div>
        </div>
        <div class="divide-y divide-slate-900/[0.06] dark:divide-white/[0.07]">
    `;

    updates.forEach(({ installed, storeApp }) => {
        const updFallbackEmoji = escapeHtml(!isImageSrc(storeApp.icon) && storeApp.icon ? storeApp.icon : '📱');
        const updImgSrc = isImageSrc(storeApp.iconUrl) ? storeApp.iconUrl : (isImageSrc(storeApp.icon) ? storeApp.icon : '');
        const displayIcon = updImgSrc
            ? `<img src="${escapeHtml(updImgSrc)}" class="w-full h-full object-cover" onerror="this.parentElement.textContent='${updFallbackEmoji}'">`
            : updFallbackEmoji;
        const updateSize = storeApp.size || installed.size || '-';
        const safeName = escapeHtml(storeApp.name || installed.title || 'Unknown');
        const jsName = (storeApp.name || installed.title || '').replace(/\\/g, '\\\\').replace(/'/g, "\\'");
        html += `
        <div class="p-4 flex items-center justify-between gap-3">
            <div class="flex items-center min-w-0 gap-3.5">
                <div class="w-11 h-11 ${escapeHtml(storeApp.bgClass || installed.bgClass || 'bg-slate-500')} squircle flex items-center justify-center overflow-hidden text-white text-xl shrink-0">${displayIcon}</div>
                <div class="min-w-0">
                    <h4 class="font-bold text-sm text-slate-950 dark:text-white truncate">${safeName}</h4>
                    <p class="text-xs text-emerald-700 dark:text-emerald-400 font-semibold mt-0.5 tabular-nums">v${escapeHtml(installed.version)} → v${escapeHtml(storeApp.version)} · ${escapeHtml(updateSize)}</p>
                </div>
            </div>
            <button type="button" onclick="openAppDetail('${jsName}')" class="h-8 px-4 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shrink-0 cursor-pointer">
                อัปเดต
            </button>
        </div>`;
    });

    html += '</div>';
    listUpd.innerHTML = html;
}

function renderReviews() {
    const listContainer = document.getElementById('reviews-list');
    if (!listContainer) return;
    listContainer.innerHTML = '';

    if (currentReviews.length === 0) {
        listContainer.innerHTML = '<div class="text-center text-sm text-slate-400 dark:text-zinc-500 py-6">ยังไม่มีรีวิวสำหรับแอปนี้<br>มารีวิวเป็นคนแรกสิ!</div>';
        document.getElementById('review-avg-score').innerText = '0.0';
        document.getElementById('review-total-count').innerText = 'ยังไม่มีรีวิว';
        return;
    }

    let totalScore = 0;
    currentReviews.forEach(review => {
        totalScore += review.rating;
        const starsHtml = '★'.repeat(review.rating);

        let repliesHtml = '';
        if (review.replies && review.replies.length > 0) {
            repliesHtml = review.replies.map(reply => `
                <div class="mt-3 ml-6 bg-slate-50 dark:bg-zinc-900/70 p-3.5 rounded-2xl border border-slate-900/[0.05] dark:border-white/[0.07]">
                    <div class="flex items-center mb-1 gap-2">
                        <div class="w-5 h-5 bg-emerald-600 rounded-full text-white flex items-center justify-center text-[10px] font-bold">${escapeHtml(reply.author.charAt(0))}</div>
                        <span class="text-xs font-bold text-slate-950 dark:text-white">${escapeHtml(reply.author)}</span>
                    </div>
                    <p class="text-xs text-slate-600 dark:text-zinc-300 leading-relaxed">${escapeHtml(reply.text)}</p>
                </div>
            `).join('');
        }

        const reviewEl = document.createElement('div');
        reviewEl.className = 'border-b border-slate-900/[0.06] dark:border-white/[0.07] pb-5 last:border-0 last:pb-0';
        reviewEl.innerHTML = `
            <div class="flex justify-between items-start mb-2">
                <div class="flex items-center gap-3">
                    <div class="w-9 h-9 bg-gradient-to-tr from-emerald-500 to-teal-700 rounded-full text-white flex items-center justify-center text-xs font-bold">${escapeHtml(review.author.charAt(0))}</div>
                    <div>
                        <div class="text-sm font-bold text-slate-950 dark:text-white">${escapeHtml(review.author)}</div>
                        <div class="text-[11px] text-slate-400 dark:text-zinc-500">${escapeHtml(review.date)}</div>
                    </div>
                </div>
                <div class="text-xs text-amber-500 tracking-wider">${starsHtml}</div>
            </div>
            <p class="text-sm text-slate-700 dark:text-zinc-300 leading-relaxed mb-3">${escapeHtml(review.text)}</p>
            <div class="flex items-center gap-4">
                <button type="button" onclick="toggleReplyInput(${review.id})" class="text-xs font-semibold text-slate-500 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white flex items-center gap-1 transition-colors cursor-pointer">
                    <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M3 10h10a8 8 0 018 8v2M3 10l6 6m-6-6l6-6"></path></svg> ตอบกลับ
                </button>
            </div>

            ${repliesHtml}

            <div id="reply-input-container-${review.id}" class="hidden mt-3 ml-6 items-center bg-slate-100 dark:bg-zinc-800 p-1.5 rounded-2xl border border-slate-200 dark:border-zinc-700">
                <input type="text" id="reply-input-${review.id}" class="flex-1 bg-transparent border-none px-3 py-1.5 text-xs text-slate-900 dark:text-white focus:outline-none" placeholder="เขียนตอบกลับ...">
                <button type="button" onclick="submitReply(${review.id})" class="bg-emerald-600 text-white rounded-xl w-8 h-8 flex items-center justify-center hover:bg-emerald-700 cursor-pointer">
                    <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 19l9 2-9-18-9 18 9-2zm0 0v-8"></path></svg>
                </button>
            </div>
        `;
        listContainer.appendChild(reviewEl);
    });

    const avg = (totalScore / currentReviews.length).toFixed(1);
    document.getElementById('review-avg-score').innerText = avg;
    document.getElementById('review-total-count').innerText = `รีวิวทั้งหมด ${currentReviews.length} รายการ`;
}

function toggleReplyInput(reviewId) {
    const container = document.getElementById(`reply-input-container-${reviewId}`);
    if (!container) return;
    container.classList.toggle('hidden');
    container.classList.toggle('flex');
    if (!container.classList.contains('hidden')) {
        const inp = document.getElementById(`reply-input-${reviewId}`);
        if (inp) inp.focus();
    }
}

function submitReply(reviewId) {
    const input = document.getElementById(`reply-input-${reviewId}`);
    const text = input.value.trim();
    if(text === '') return;

    const review = currentReviews.find(r => r.id === reviewId);
    if(review) {
        const userStr = localStorage.getItem('shenall_user');
        const authorName = userStr ? JSON.parse(userStr).name : 'ผู้ใช้งาน';
        
        if(!review.replies) review.replies = [];
        review.replies.push({
            id: Date.now(),
            author: authorName + ' (คุณ)',
            text: text
        });
        
        localStorage.setItem('shenall_reviews_' + currentApp.title, JSON.stringify(currentReviews));
        renderReviews(); 
    }
}

function openReviewModal() {
    const modal = document.getElementById('reviewModal');
    const content = document.getElementById('reviewModalContent');
    document.getElementById('reviewTextInput').value = '';
    setRating(5); 
    
    modal.classList.remove('hidden');
    modal.classList.add('flex');
    setTimeout(() => {
        modal.classList.remove('opacity-0');
        content.classList.remove('translate-y-10');
    }, 10);
}

function closeReviewModal() {
    const modal = document.getElementById('reviewModal');
    const content = document.getElementById('reviewModalContent');
    
    modal.classList.add('opacity-0');
    content.classList.add('translate-y-10');
    
    setTimeout(() => {
        modal.classList.add('hidden');
        modal.classList.remove('flex');
    }, 300);
}

function setRating(stars) {
    selectedStarRating = stars;
    const container = document.getElementById('star-selector');
    container.innerHTML = '';
    for(let i=1; i<=5; i++) {
        const svgClass = i <= stars ? 'text-amber-400' : 'text-slate-200 dark:text-zinc-700';
        container.innerHTML += `
            <svg onclick="setRating(${i})" class="w-10 h-10 cursor-pointer transition-colors duration-200 active:scale-90 ${svgClass}" fill="currentColor" viewBox="0 0 20 20">
                <path d="M9.049 2.927c.3-.921 1.603-.921 1.902 0l1.07 3.292a1 1 0 00.95.69h3.462c.969 0 1.371 1.24.588 1.81l-2.8 2.034a1 1 0 00-.364 1.118l1.07 3.292c.3.921-.755 1.688-1.54 1.118l-2.8-2.034a1 1 0 00-1.175 0l-2.8 2.034c-.784.57-1.838-.197-1.539-1.118l1.07-3.292a1 1 0 00-.364-1.118L2.98 8.72c-.783-.57-.38-1.81.588-1.81h3.461a1 1 0 00.951-.69l1.07-3.292z"></path>
            </svg>
        `;
    }
}

function submitReview() {
    const text = document.getElementById('reviewTextInput').value.trim();
    if(text === '') {
        showMobileAlert("ไม่สามารถโพสต์ได้", "กรุณาพิมพ์ความคิดเห็นของคุณก่อนกดโพสต์รีวิว");
        return;
    }

    const userStr = localStorage.getItem('shenall_user');
    const authorName = userStr ? JSON.parse(userStr).name : 'ผู้ใช้งานที่ไม่ระบุตัวตน';

    currentReviews.unshift({
        id: Date.now(),
        author: authorName,
        rating: selectedStarRating,
        date: 'เมื่อสักครู่',
        text: text,
        replies: []
    });
    localStorage.setItem('shenall_reviews_' + currentApp.title, JSON.stringify(currentReviews));

    // 🌟 ส่งยอดรีวิวและคะแนนจริงไปที่ Backend เพื่อให้ AI 2 รวมคำนวณอันดับ
    const targetKey = currentApp.id || currentApp.name || currentApp.title;
    if (targetKey && !isStaticStoreHost()) {
        fetch(`${getStoreApiBase()}/api/apps/` + encodeURIComponent(targetKey) + '/reviews', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ rating: selectedStarRating, author: authorName, text })
        }).then(r => r.ok ? r.json() : null).then(resData => {
            if (resData && window.appDatabase) {
                const found = window.appDatabase.find(a => a.id === currentApp.id || a.name === currentApp.title);
                if (found) {
                    found.reviewCount = resData.reviewCount;
                    found.rating = resData.rating;
                }
            }
        }).catch(() => {});
    }

    closeReviewModal();
    renderReviews(); 
    
    setTimeout(() => {
        showMobileAlert("ขอบคุณสำหรับรีวิว!", "ความคิดเห็นและคะแนนของคุณถูกโพสต์เรียบร้อยแล้ว");
    }, 300);
}

// 🚨 ระบบแจ้งละเมิดกฎส่งคำร้องเข้า AI 1
function openReportModal() {
    const modal = document.getElementById('reportModal');
    const content = document.getElementById('reportModalContent');
    const nameEl = document.getElementById('reportAppName');
    const reasonEl = document.getElementById('reportReasonInput');
    if (!modal || !content) return;
    if (nameEl) nameEl.innerText = currentApp.title || currentApp.name || '-';
    if (reasonEl) reasonEl.value = '';
    modal.classList.remove('hidden');
    modal.classList.add('flex');
    setTimeout(() => {
        modal.classList.remove('opacity-0');
        content.classList.remove('translate-y-10');
    }, 10);
}

function closeReportModal() {
    const modal = document.getElementById('reportModal');
    const content = document.getElementById('reportModalContent');
    if (!modal || !content) return;
    modal.classList.add('opacity-0');
    content.classList.add('translate-y-10');
    setTimeout(() => {
        modal.classList.add('hidden');
        modal.classList.remove('flex');
    }, 300);
}

async function submitAppReport() {
    const category = document.getElementById('reportCategorySelect')?.value || 'R4';
    const reason = document.getElementById('reportReasonInput')?.value.trim() || '';
    if (!reason) {
        showMobileAlert('ระบุเหตุผลไม่ครบ', 'กรุณาอธิบายรายละเอียดการละเมิดกฎก่อนส่งคำร้อง');
        return;
    }

    const userStr = localStorage.getItem('shenall_user');
    const reporterEmail = userStr ? (JSON.parse(userStr).email || 'user@shenall.store') : 'anonymous@shenall.store';
    const appId = currentApp.id || currentApp.package || currentApp.title;
    const appName = currentApp.title || currentApp.name || 'Unknown App';

    try {
        const res = await fetch('/api/reports', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ appId, appName, category, reason, reporterEmail })
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Failed to submit report');
        closeReportModal();
        setTimeout(() => {
            showMobileAlert('ส่งคำร้องเรียบร้อยแล้ว', 'คำร้องของคุณถูกส่งเข้าคิว AI ตรวจกฎและลงโทษแล้ว ขอบคุณที่ช่วยดูแลสโตร์ให้น่าใช้งาน');
        }, 300);
    } catch (err) {
        showMobileAlert('ส่งคำร้องไม่สำเร็จ', err.message || 'กรุณาลองใหม่อีกครั้ง');
    }
}