(function (global) {
    'use strict';

    const DEFAULT_CLIENT_ID = 'vid_54cfbf777092132a';
    const DEFAULT_ORIGIN = 'https://omniauth-connect.ai.studio';
    const DEFAULT_DISCOVERY_URL = `${DEFAULT_ORIGIN}/.well-known/openid-configuration`;
    const DEFAULT_SCOPE = 'openid profile email phone';
    const DEFAULT_ADMIN_EMAILS = ['zeegodstudio04@gmail.com'];
    const TX_STORAGE_KEY = 'veloid_pkce_tx';
    const RETURN_TO_KEY = 'veloid_return_to';

    function isAdminEmail(email) {
        const clean = String(email || '').trim().toLowerCase();
        return Boolean(clean && DEFAULT_ADMIN_EMAILS.includes(clean));
    }

    let cachedConfig = null;
    let prefetchPromise = null;

    function base64UrlEncode(bytes) {
        let binary = '';
        const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
        for (let i = 0; i < arr.length; i++) {
            binary += String.fromCharCode(arr[i]);
        }
        return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    }

    function generateRandomVerifier() {
        const bytes = new Uint8Array(48);
        crypto.getRandomValues(bytes);
        return base64UrlEncode(bytes);
    }

    async function computeS256Challenge(verifier) {
        const data = new TextEncoder().encode(verifier);
        const digest = await crypto.subtle.digest('SHA-256', data);
        return base64UrlEncode(new Uint8Array(digest));
    }

    function decodeJwtPayload(jwt) {
        if (!jwt || typeof jwt !== 'string') return null;
        const parts = jwt.split('.');
        if (parts.length < 2) return null;
        try {
            const b64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
            const padded = b64 + '='.repeat((4 - (b64.length % 4)) % 4);
            const binary = atob(padded);
            const bytes = new Uint8Array(binary.length);
            for (let i = 0; i < binary.length; i++) {
                bytes[i] = binary.charCodeAt(i);
            }
            const jsonStr = new TextDecoder().decode(bytes);
            return JSON.parse(jsonStr);
        } catch {
            return null;
        }
    }

    function getRedirectUri() {
        if (cachedConfig && cachedConfig.redirectUriOverride) {
            return cachedConfig.redirectUriOverride;
        }
        const isNativeAndroid = Boolean(
            (global.ShenallNative && typeof global.ShenallNative.isAndroidApp === 'function' && global.ShenallNative.isAndroidApp()) ||
            /ShenallAndroidApp/i.test(navigator.userAgent || '')
        );
        return `${window.location.origin}/simulator/callback`;
    }

    async function fetchWithTimeout(url, options, timeoutMs) {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), timeoutMs);
        try {
            return await fetch(url, { ...(options || {}), signal: controller.signal });
        } finally {
            clearTimeout(timer);
        }
    }

    async function loadConfig() {
        if (cachedConfig) return cachedConfig;
        if (prefetchPromise) return prefetchPromise;

        prefetchPromise = (async () => {
            let clientId = DEFAULT_CLIENT_ID;
            let discoveryUrl = DEFAULT_DISCOVERY_URL;
            let origin = DEFAULT_ORIGIN;
            let redirectUriOverride = '';

            const host = (window.location.hostname || '').toLowerCase();
            let customApiBase = '';
            try {
                const saved = (localStorage.getItem('shenall_api_base') || '').trim().replace(/\/+$/, '');
                if (/^https?:\/\//i.test(saved)) customApiBase = saved;
            } catch {}
            const hasActiveBackend = Boolean(document.querySelector('meta[name="shenall-backend"][content="active"]'));
            const isStaticHost = !hasActiveBackend && !customApiBase && (host.endsWith('.github.io') || host === 'shenweb.swplayer.online');

            if (!isStaticHost) {
                try {
                    const srvRes = await fetchWithTimeout(`${customApiBase}/api/oauth/config`, { method: 'GET' }, 2500);
                    const srvCt = (srvRes.headers.get('content-type') || '').toLowerCase();
                    if (srvRes.ok && srvCt.includes('application/json')) {
                        const srvData = await srvRes.json();
                        if (srvData.veloidClientId && srvData.veloidClientId !== 'vid_cde3d8011ceccd0f') {
                            clientId = srvData.veloidClientId;
                        }
                        if (srvData.veloidDiscoveryUrl && /^https?:\/\/\S+$/i.test(srvData.veloidDiscoveryUrl)) {
                            discoveryUrl = srvData.veloidDiscoveryUrl;
                        }
                        if (srvData.veloidOrigin && /^https?:\/\/\S+$/i.test(srvData.veloidOrigin)) {
                            origin = srvData.veloidOrigin;
                        }
                        if (srvData.veloidRedirectUri && /^https?:\/\/\S+$/i.test(srvData.veloidRedirectUri)) {
                            redirectUriOverride = srvData.veloidRedirectUri;
                        }
                    }
                } catch {
                    // Use defaults cleanly
                }
            }

            let authorizationEndpoint = `${origin}/authorize`;
            let tokenEndpoint = `${origin}/api/oauth/token`;
            let userinfoEndpoint = `${origin}/api/oauth/userinfo`;

            try {
                const discRes = await fetchWithTimeout(discoveryUrl, { method: 'GET', mode: 'cors' }, 3000);
                const ct = (discRes.headers.get('content-type') || '').toLowerCase();
                if (discRes.ok && ct.includes('application/json')) {
                    const disc = await discRes.json();
                    if (disc.authorization_endpoint) authorizationEndpoint = disc.authorization_endpoint;
                    if (disc.token_endpoint) tokenEndpoint = disc.token_endpoint;
                    if (disc.userinfo_endpoint) userinfoEndpoint = disc.userinfo_endpoint;
                }
            } catch {
                // Fallback to standard OIDC endpoints if Discovery isn't CORS-accessible from this origin
            }

            cachedConfig = {
                clientId,
                origin,
                discoveryUrl,
                authorizationEndpoint,
                tokenEndpoint,
                userinfoEndpoint,
                redirectUriOverride,
                scope: DEFAULT_SCOPE,
            };
            return cachedConfig;
        })();

        return prefetchPromise;
    }

    function saveTx(tx) {
        try {
            localStorage.setItem(TX_STORAGE_KEY, JSON.stringify(tx));
            localStorage.setItem(RETURN_TO_KEY, tx.returnTo || '/index.html');
        } catch {
            // Ignore storage restriction errors
        }
    }

    function readTx() {
        try {
            const raw = localStorage.getItem(TX_STORAGE_KEY);
            if (!raw) return null;
            const parsed = JSON.parse(raw);
            if (!parsed || !parsed.state || !parsed.codeVerifier) return null;
            if (Date.now() - (parsed.createdAt || 0) > 15 * 60 * 1000) {
                clearTx();
                return null;
            }
            return parsed;
        } catch {
            return null;
        }
    }

    function clearTx() {
        try {
            localStorage.removeItem(TX_STORAGE_KEY);
            localStorage.removeItem(RETURN_TO_KEY);
        } catch {
            // Ignore
        }
    }

    async function exchangeCodeAndCreateSession(code, tx) {
        const cfg = await loadConfig();
        let accessToken = '';
        let idToken = '';
        let claims = null;
        let browserExchangeError = null;

        // 1. Try direct Public PKCE token exchange from browser (holds AI Studio / VeloID session)
        try {
            const tokenBody = new URLSearchParams({
                grant_type: 'authorization_code',
                code,
                redirect_uri: tx.redirectUri || getRedirectUri(),
                client_id: cfg.clientId,
                code_verifier: tx.codeVerifier,
            });
            const tokenRes = await fetchWithTimeout(
                cfg.tokenEndpoint,
                {
                    method: 'POST',
                    mode: 'cors',
                    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
                    body: tokenBody.toString(),
                },
                8000
            );
            const ct = (tokenRes.headers.get('content-type') || '').toLowerCase();
            if (ct.includes('application/json')) {
                const tokenJson = await tokenRes.json();
                if (!tokenRes.ok) {
                    throw new Error(tokenJson.error_description || tokenJson.error || `Token HTTP ${tokenRes.status}`);
                }
                accessToken = tokenJson.access_token || '';
                idToken = tokenJson.id_token || '';
                if (idToken) {
                    claims = decodeJwtPayload(idToken) || null;
                }
                if (accessToken) {
                    try {
                        const uiRes = await fetchWithTimeout(
                            cfg.userinfoEndpoint,
                            {
                                method: 'GET',
                                mode: 'cors',
                                headers: { Authorization: `Bearer ${accessToken}` },
                            },
                            5000
                        );
                        const uiCt = (uiRes.headers.get('content-type') || '').toLowerCase();
                        if (uiRes.ok && uiCt.includes('application/json')) {
                            const uiJson = await uiRes.json();
                            claims = { ...(claims || {}), ...uiJson };
                        }
                    } catch {
                        // id_token claims may already be sufficient
                    }
                }
            }
        } catch (err) {
            browserExchangeError = err;
        }

        const buildLocalUser = async (rawClaims) => {
            const c = rawClaims || {};
            const sub = String(c.sub || c.id || '').trim();
            const rawEmail = String(c.email || '').trim().toLowerCase();
            if (!sub && !rawEmail) return null;
            const email = rawEmail || `${sub.replace(/[^a-zA-Z0-9._-]/g, '_')}@veloid.user`;
            const name = String(c.name || c.preferred_username || c.nickname || email.split('@')[0] || 'VeloID User').trim();
            const rawAvatar = typeof (c.picture || c.avatar) === 'string' ? String(c.picture || c.avatar).trim() : '';
            const avatar = /^https?:\/\//i.test(rawAvatar) ? rawAvatar : '';
            const phone = String(c.phone_number || c.phone || '').trim();
            let storeId = 'SHEN-VELO';
            try {
                const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(email));
                storeId = 'SHEN-' + Array.from(new Uint8Array(digest)).slice(0, 4).map((b) => b.toString(16).padStart(2, '0')).join('').toUpperCase();
            } catch {}
            return {
                email,
                name,
                ...(avatar ? { avatar } : {}),
                ...(phone ? { phone } : {}),
                ...(sub ? { sub } : {}),
                provider: 'veloid',
                isAdmin: isAdminEmail(rawEmail || email),
                storeId,
            };
        };

        const host = (window.location.hostname || '').toLowerCase();
        let customApiBase = '';
        try {
            const saved = (localStorage.getItem('shenall_api_base') || '').trim().replace(/\/+$/, '');
            if (/^https?:\/\//i.test(saved)) customApiBase = saved;
        } catch {}
        const hasActiveBackend = Boolean(document.querySelector('meta[name="shenall-backend"][content="active"]'));
        const isStaticHost = !hasActiveBackend && !customApiBase && (host.endsWith('.github.io') || host === 'shenweb.swplayer.online');

        // 2. On static hosts (e.g. GitHub Pages), persist directly from verified VeloID claims (avoids HTTP 405)
        if (isStaticHost && claims) {
            const localUser = await buildLocalUser(claims);
            if (localUser) {
                localStorage.setItem('shenall_user', JSON.stringify(localUser));
                return localUser;
            }
        }

        // 3. Sync verified tokens/claims with backend (or fallback to local claims on 404/405/network error)
        const sessionPayload = claims || accessToken || idToken
            ? {
                  provider: 'veloid',
                  accessToken,
                  idToken,
                  claims,
              }
            : {
                  provider: 'veloid',
                  code,
                  codeVerifier: tx.codeVerifier,
                  redirectUri: tx.redirectUri || getRedirectUri(),
              };

        try {
            const sessionRes = await fetch(`${customApiBase}/api/oauth/veloid/session`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(sessionPayload),
            });
            if ((sessionRes.status === 404 || sessionRes.status === 405) && claims) {
                const localUser = await buildLocalUser(claims);
                if (localUser) {
                    localStorage.setItem('shenall_user', JSON.stringify(localUser));
                    return localUser;
                }
            }
            const sessionData = await sessionRes.json().catch(() => ({}));
            if (sessionRes.ok && sessionData.success && sessionData.user) {
                localStorage.setItem('shenall_user', JSON.stringify(sessionData.user));
                return sessionData.user;
            }
            if (claims) {
                const localUser = await buildLocalUser(claims);
                if (localUser) {
                    localStorage.setItem('shenall_user', JSON.stringify(localUser));
                    return localUser;
                }
            }
            const detail =
                sessionData.error ||
                (browserExchangeError && browserExchangeError.message) ||
                'ไม่สามารถแลกเปลี่ยนโทเค็นกับ VeloID ได้';
            throw new Error(detail);
        } catch (err) {
            if (claims) {
                const localUser = await buildLocalUser(claims);
                if (localUser) {
                    localStorage.setItem('shenall_user', JSON.stringify(localUser));
                    return localUser;
                }
            }
            throw err;
        }
    }

    async function loginWithPopup({ onProgress, onSuccess, onError } = {}) {
        const redirectUri = getRedirectUri();
        const isNativeAndroidWebView = Boolean(
            (global.ShenallNative && typeof global.ShenallNative.isAndroidApp === 'function' && global.ShenallNative.isAndroidApp()) ||
            /ShenallAndroidApp/i.test(navigator.userAgent || '')
        );

        let popup = null;
        if (!isNativeAndroidWebView) {
            // Open popup synchronously inside user click gesture so browser won't block it
            const width = 520;
            const height = 680;
            const left = Math.max(0, Math.round((window.screen.width - width) / 2));
            const top = Math.max(0, Math.round((window.screen.height - height) / 2));
            popup = window.open(
                'about:blank',
                'veloid_oauth_popup',
                `width=${width},height=${height},left=${left},top=${top},scrollbars=yes,resizable=yes`
            );

            if (!popup) {
                const err = new Error('เบราว์เซอร์บล็อกหน้าต่างป๊อปอัป กรุณาอนุญาต Pop-up เพื่อเข้าสู่ระบบด้วย VeloID');
                if (typeof onError === 'function') onError(err);
                return;
            }

            try {
                popup.document.write(
                    '<!doctype html><html><body style="font-family:sans-serif;display:flex;align-items:center;justify-content:center;height:100vh;margin:0;background:#f8fafc;color:#0f172a;"><p style="font-weight:700;">กำลังเชื่อมต่อไปยัง VeloID...</p></body></html>'
                );
            } catch {
                // Ignore cross-origin document write errors
            }
        }

        try {
            const cfg = await loadConfig();
            const codeVerifier = generateRandomVerifier();
            const codeChallenge = await computeS256Challenge(codeVerifier);
            const state = crypto.randomUUID ? crypto.randomUUID() : generateRandomVerifier().slice(0, 24);
            const nonce = crypto.randomUUID ? crypto.randomUUID() : generateRandomVerifier().slice(0, 24);

            const tx = {
                codeVerifier,
                state,
                nonce,
                redirectUri,
                returnTo: window.location.pathname || '/index.html',
                createdAt: Date.now(),
            };
            saveTx(tx);

            const params = new URLSearchParams({
                client_id: cfg.clientId,
                redirect_uri: redirectUri,
                response_type: 'code',
                scope: cfg.scope,
                state,
                nonce,
                code_challenge: codeChallenge,
                code_challenge_method: 'S256',
            });
            const authUrl = `${cfg.authorizationEndpoint}?${params.toString()}`;

            let settled = false;
            let closedPollTimer = null;

            const cleanup = () => {
                window.removeEventListener('message', onMessage);
                if (closedPollTimer) {
                    clearInterval(closedPollTimer);
                    closedPollTimer = null;
                }
            };

            const onMessage = async (event) => {
                const origin = event.origin || '';
                if (
                    origin !== window.location.origin &&
                    !origin.endsWith('.run.app') &&
                    !origin.includes('localhost') &&
                    !origin.includes('ai.studio') &&
                    !origin.includes('swplayer.online')
                ) {
                    return;
                }
                const data = event.data;
                if (!data || (data.type !== 'VELOID_AUTH_CALLBACK' && data.type !== 'veloid-oauth-callback')) return;

                settled = true;
                cleanup();

                if (data.error) {
                    clearTx();
                    const rawDesc = String(data.error_description || data.error);
                    const friendly = rawDesc.toLowerCase().includes('redirect')
                        ? `Redirect URI ยังไม่ได้ลงทะเบียนใน VeloID: กรุณาเพิ่ม ${redirectUri}`
                        : `VeloID ปฏิเสธการเข้าสู่ระบบ: ${rawDesc}`;
                    if (typeof onError === 'function') onError(new Error(friendly));
                    return;
                }

                if (!data.code) {
                    clearTx();
                    if (typeof onError === 'function') onError(new Error('ไม่ได้รับ Authorization Code จาก VeloID'));
                    return;
                }

                if (data.state && data.state !== tx.state) {
                    clearTx();
                    if (typeof onError === 'function') onError(new Error('ค่า State ไม่ตรงกัน (ความปลอดภัยไม่ผ่าน) กรุณาลองใหม่'));
                    return;
                }

                try {
                    if (typeof onProgress === 'function') onProgress('กำลังยืนยันตัวตนกับ VeloID...');
                    const user = await exchangeCodeAndCreateSession(data.code, tx);
                    clearTx();
                    if (typeof onSuccess === 'function') await onSuccess(user);
                } catch (exchangeErr) {
                    clearTx();
                    if (typeof onError === 'function') onError(exchangeErr);
                }
            };

            if (!popup) {
                // In native Android WebView: navigate directly with VeloID callback returning to this app
                window.location.href = authUrl;
                return;
            }

            window.addEventListener('message', onMessage);
            closedPollTimer = setInterval(() => {
                if (popup.closed && !settled) {
                    settled = true;
                    cleanup();
                    clearTx();
                    if (typeof onError === 'function') {
                        onError(new Error('ยกเลิกการเข้าสู่ระบบ VeloID (ปิดหน้าต่างก่อนเสร็จสิ้น)'));
                    }
                }
            }, 500);

            popup.location.replace(authUrl);
        } catch (err) {
            try {
                if (popup) popup.close();
            } catch {
                // Ignore
            }
            clearTx();
            if (typeof onError === 'function') onError(err);
        }
    }

    async function handleNativeCallback(code, state, error) {
        if (error) {
            clearTx();
            if (typeof global.showToast === 'function') global.showToast('⚠️ ' + error);
            return { handled: true, error: new Error(error) };
        }
        if (!code) return { handled: false };
        const tx = readTx() || { redirectUri: 'myapp://auth/callback', codeVerifier: '' };
        if (state && tx.state && state !== tx.state) {
            clearTx();
            return { handled: true, error: new Error('ค่า State ไม่ตรงกัน') };
        }
        try {
            const user = await exchangeCodeAndCreateSession(code, tx);
            clearTx();
            if (typeof global.checkUserLoginState === 'function') global.checkUserLoginState();
            if (typeof global.showToast === 'function') global.showToast('ยินดีต้อนรับ ' + (user.name || 'VeloID'));
            return { handled: true, user };
        } catch (err) {
            clearTx();
            if (typeof global.showToast === 'function') global.showToast('⚠️ ' + (err.message || 'เข้าสู่ระบบไม่สำเร็จ'));
            return { handled: true, error: err };
        }
    }

    async function handleRedirectFallback() {
        const urlParams = new URLSearchParams(window.location.search);
        const code = urlParams.get('veloid_code') || urlParams.get('code');
        const state = urlParams.get('state');
        const errParam = urlParams.get('veloid_error') || urlParams.get('error');

        if (!code && !errParam) {
            return { handled: false };
        }

        const tx = readTx();
        // Clean query string cleanly while keeping non-auth params like ?id=
        urlParams.delete('veloid_code');
        urlParams.delete('code');
        urlParams.delete('state');
        urlParams.delete('veloid_error');
        urlParams.delete('error');
        urlParams.delete('error_description');
        const remaining = urlParams.toString();
        const cleanUrl = window.location.pathname + (remaining ? `?${remaining}` : '');
        window.history.replaceState({}, document.title, cleanUrl);

        if (errParam) {
            clearTx();
            return { handled: true, error: new Error(errParam) };
        }

        if (!tx) {
            // Not a VeloID PKCE transaction
            return { handled: false };
        }

        if (state && state !== tx.state) {
            clearTx();
            return { handled: true, error: new Error('ค่า State ไม่ตรงกัน กรุณาลองเข้าสู่ระบบใหม่') };
        }

        try {
            const user = await exchangeCodeAndCreateSession(code, tx);
            clearTx();
            return { handled: true, user };
        } catch (err) {
            clearTx();
            return { handled: true, error: err };
        }
    }

    // OAuth discovery config is loaded lazily inside loadConfig() when user starts sign-in.

    global.VeloIDAuth = {
        CLIENT_ID: DEFAULT_CLIENT_ID,
        ORIGIN: DEFAULT_ORIGIN,
        DISCOVERY_URL: DEFAULT_DISCOVERY_URL,
        SCOPE: DEFAULT_SCOPE,
        isAdminEmail,
        getRedirectUri,
        loadConfig,
        loginWithPopup,
        handleNativeCallback,
        handleRedirectFallback,
    };
})(window);
