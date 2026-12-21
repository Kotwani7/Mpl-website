const id = document.getElementById('root').dataset.ga;
const preference = 'mpl-analytics';
const canonical = document.querySelector('link[rel="canonical"]');
export const analyticsAvailable = Boolean(id && canonical && new URL(canonical.href).origin === location.origin);

export function analyticsChoice() {
  try { return localStorage.getItem(preference); } catch { return 'declined'; }
}

let allowed = analyticsAvailable && analyticsChoice() === 'allowed';
let lastPage;
let currentPage;

function gtag() {
  window.dataLayer.push(arguments);
}

export function recordPage(url, title) {
  currentPage = url ? { url, title } : null;
  if (!allowed || !url || url === lastPage) return;
  if (!window.gtag) {
    window.dataLayer = window.dataLayer || [];
    window.gtag = gtag;
    gtag('consent', 'default', {
      ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied', analytics_storage: 'granted'
    });
    gtag('js', new Date());
    gtag('config', id, {
      send_page_view: false, allow_google_signals: false, allow_ad_personalization_signals: false,
      cookie_domain: location.hostname, page_location: url, page_referrer: ''
    });
    const script = document.createElement('script');
    script.async = true;
    script.src = 'https://www.googletagmanager.com/gtag/js?id=' + id;
    document.head.append(script);
  }
  // Use only canonical URLs. Filters, form contents and organiser links stay out of reports.
  const referrer = document.referrer && new URL(document.referrer).origin;
  gtag('event', 'page_view', {
    page_location: url, page_title: title, page_referrer: lastPage || (referrer === location.origin ? '' : referrer)
  });
  lastPage = url;
}

export function chooseAnalytics(accept) {
  allowed = accept && analyticsAvailable;
  try { localStorage.setItem(preference, allowed ? 'allowed' : 'declined'); } catch { /* This tab only. */ }
  window['ga-disable-' + id] = !allowed;
  if (allowed && currentPage) recordPage(currentPage.url, currentPage.title);
  if (!allowed) {
    lastPage = null;
    for (const name of ['_ga', '_ga_' + id.slice(2)]) {
      document.cookie = name + '=; Max-Age=0; Path=/; Domain=' + location.hostname;
    }
  }
}
