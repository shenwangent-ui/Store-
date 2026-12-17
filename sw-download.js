/* Shenall Store — Background Download Service Worker */
self.addEventListener('install', () => {
    self.skipWaiting();
});

self.addEventListener('activate', (event) => {
    event.waitUntil(self.clients.claim());
});

self.addEventListener('backgroundfetchsuccess', (event) => {
    const registration = event.registration;
    event.waitUntil((async () => {
        try {
            const title = registration.id || 'Shenall Store';
            const clientsList = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
            for (const client of clientsList) {
                client.postMessage({ type: 'SHENALL_BG_FETCH_DONE', id: registration.id, status: 'success' });
            }
            if (typeof event.updateUI === 'function') {
                await event.updateUI({ title: `ดาวน์โหลด ${title} เสร็จสิ้น` });
            }
        } catch {
            // Ignore UI update failures
        }
    })());
});

self.addEventListener('backgroundfetchfail', (event) => {
    const registration = event.registration;
    event.waitUntil((async () => {
        try {
            const clientsList = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
            for (const client of clientsList) {
                client.postMessage({ type: 'SHENALL_BG_FETCH_DONE', id: registration.id, status: 'error' });
            }
            if (typeof event.updateUI === 'function') {
                await event.updateUI({ title: 'ดาวน์โหลดไม่สำเร็จ' });
            }
        } catch {
            // Ignore
        }
    })());
});

self.addEventListener('backgroundfetchclick', (event) => {
    event.waitUntil((async () => {
        const clientsList = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
        if (clientsList.length > 0 && 'focus' in clientsList[0]) {
            return clientsList[0].focus();
        }
        if (self.clients.openWindow) {
            return self.clients.openWindow('./');
        }
    })());
});
