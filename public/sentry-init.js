// Error monitoring with Sentry (vendored SDK in vendor/sentry.min.js, loaded
// just before this file). Sends JavaScript errors and a sample of page-load
// timings, nothing else: no session replay, no IP address, and no requests to
// other sites (Google Maps requests can carry map coordinates, which after a
// "Near me" lookup are close to the viewer's location).
// The DSN only says where to send events; it is public by design.
(() => {
    const SENTRY_DSN = 'https://da5bc37f4b2df1cc665d2d65be1f9e3d@o4512667246264320.ingest.de.sentry.io/4512667258126416';
    // Share of page loads whose timings are sent. Errors are always sent.
    const TRACES_SAMPLE_RATE = 0.1;

    if (!SENTRY_DSN || !window.Sentry) {
        return;
    }

    const isSameOrigin = (url) => {
        try {
            return new URL(url, window.location.href).origin === window.location.origin;
        } catch {
            return false;
        }
    };

    window.Sentry.init({
        dsn: SENTRY_DSN,
        // Replaced by Vercel's environment (production/preview) once known.
        environment: window.location.hostname === 'hagioi.app' ? 'production' : 'development',
        integrations: [
            window.Sentry.browserTracingIntegration({
                shouldCreateSpanForRequest: isSameOrigin,
            }),
        ],
        tracesSampleRate: TRACES_SAMPLE_RATE,
        dataCollection: { userInfo: false },
        beforeBreadcrumb(breadcrumb) {
            const url = breadcrumb.data?.url;
            if ((breadcrumb.category === 'fetch' || breadcrumb.category === 'xhr') && url && !isSameOrigin(url)) {
                return null;
            }
            return breadcrumb;
        },
    });

    // The deployed commit and Vercel environment are only known from the
    // version endpoint, so they are added to events once it answers.
    fetch('/api/v1/version')
        .then((response) => (response.ok ? response.json() : null))
        .then((version) => {
            if (!version) {
                return;
            }
            window.Sentry.addEventProcessor((event) => {
                if (version.commit) {
                    event.release = event.release || version.commit;
                }
                if (version.environment) {
                    event.environment = version.environment;
                }
                return event;
            });
        })
        .catch(() => {});
})();
