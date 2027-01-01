// Use the same-origin /api path in development; Vite proxies it to the backend.
// A deployed environment can override this with VITE_API_BASE_URL.
const API_BASE = (import.meta.env.VITE_API_BASE_URL || '/api').replace(/\/$/, '');

function failure(status, message, fallback = 'Something went wrong. Please try again.') {
  if (status === 429) return 'Too many requests. Wait a moment and try again.';
  if (status >= 500) return fallback + ' The service is temporarily unavailable.';
  if (typeof message !== 'string' || !message || /sqlite|stack trace|\n\s*at |<html/i.test(message)) return fallback;
  return message;
}

async function request(path, options = {}) {
  let response;
  try {
    response = await fetch(`${API_BASE}${path}`, {
      ...options,
      ...(options.headers?.['x-admin-key'] && { redirect: 'error', cache: 'no-store' }),
      headers: { ...(options.body ? { 'Content-Type': 'application/json' } : {}), ...(options.headers || {}) }
    });
  } catch (cause) {
    const error = new Error('League information is temporarily unavailable. Please try again.');
    error.cause = cause;
    throw error;
  }
  const data = response.status === 204 ? null : await response.json().catch(error => {
    if (options.signal?.aborted) throw error;
    if (response.ok) throw new Error('The server returned an unreadable response. Please try again.');
    return {};
  });
  if (!response.ok) {
    const error = new Error(failure(response.status, data?.error));
    error.status = response.status;
    error.details = data?.details;
    throw error;
  }
  return data;
}

const adminHeaders = (key) => ({ 'x-admin-key': key });
const jsonBody = (payload) => JSON.stringify(payload);

export const api = {
  stream: () => new EventSource(API_BASE + '/live/stream'),
  scoring: (id, auth, command, preview = false) => request('/live/' + encodeURIComponent(id) + (preview ? '?preview=1' : ''), {
    method: command ? 'POST' : 'GET', headers: auth, cache: 'no-store', redirect: 'error',
    body: command ? jsonBody(command) : undefined
  }),
  payment: () => request('/jersey-payment', { cache: 'no-store' }),
  placeOrder(payload, progress) {
    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open('POST', API_BASE + '/jersey-orders');
      xhr.setRequestHeader('Content-Type', 'application/json');
      xhr.responseType = 'json';
      xhr.timeout = 60000;
      xhr.upload.onprogress = e => { if (e.lengthComputable) progress(Math.round(e.loaded * 100 / e.total)); };
      xhr.onerror = xhr.ontimeout = () => reject(new Error('Connection lost. Retry this order without paying again.'));
      xhr.onload = () => xhr.status === 201 && xhr.response?.id ? resolve(xhr.response)
        : reject(new Error(failure(xhr.status, xhr.response?.error, 'Order could not be confirmed. Retry without paying again.')));
      xhr.send(jsonBody(payload));
    });
  },
  async privateFile(key, path) {
    const response = await fetch(API_BASE + '/admin/' + path, {
      cache:'no-store', redirect:'error', headers:adminHeaders(key)
    }).catch(() => { throw new Error('Connection lost. Please try again.'); });
    if (!response.ok) throw new Error('Could not open this file. Check your access and try again.');
    return response.blob();
  },
  admin: (key, path, method = 'GET', payload) => request('/admin/' + path, {
    method, headers: adminHeaders(key), body: payload ? jsonBody(payload) : undefined,
    cache: 'no-store', redirect: 'error'
  }),
  async backup(key, file) {
    const response = await fetch(API_BASE + (file ? '/admin/restore' : '/admin/backup'), {
      method: file ? 'POST' : 'GET', cache: 'no-store', redirect: 'error',
      headers: { ...adminHeaders(key), ...(file && { 'Content-Type': 'application/octet-stream' }) },
      body: file
    }).catch(() => { throw new Error('Connection lost. Please try again.'); });
    if (!response.ok) throw new Error(failure(response.status, (await response.json().catch(() => ({}))).error, 'Backup operation failed.'));
    return file ? null : response.blob();
  },
  leagueLeaders: () => request('/leaderboards/summary'),
  site: () => request('/site'),
  manageSponsors: (key) => request('/admin/sponsors', { headers: adminHeaders(key) }),
  uploadSponsor: (dataUrl, key) => request('/admin/sponsors/artwork', {
    method: 'POST', headers: adminHeaders(key), body: jsonBody({ dataUrl })
  }),
  saveSponsor: (payload, key, id) => request('/admin/sponsors' + (id ? '/' + encodeURIComponent(id) : ''), {
    method: id ? 'PATCH' : 'POST', headers: adminHeaders(key), body: jsonBody(payload)
  }),
  match: (id, signal) => request('/matches/' + encodeURIComponent(id), { signal }),
  sponsors: () => request('/sponsors'),
  tournaments: (type = '') => request(`/tournaments${type && type !== 'overall' ? `?type=${encodeURIComponent(type)}` : ''}`),
  teams: (type = '') => request(`/teams${type && type !== 'overall' ? `?type=${encodeURIComponent(type)}` : ''}`),
  jerseys: () => request('/jerseys'),
  players: (type = '') => request(`/players${type && type !== 'overall' ? `?type=${encodeURIComponent(type)}` : ''}`),
  matches: (type = '', season = '') => { const query = new URLSearchParams(); if (type) query.set('type', type); if (season) query.set('season', season); const queryString = query.toString(); return request(`/matches${queryString ? `?${queryString}` : ''}`); },
  standings: (type = '', season = '') => { const query = new URLSearchParams(); if (type) query.set('type', type); if (season) query.set('season', season); const queryString = query.toString(); return request(`/standings${queryString ? `?${queryString}` : ''}`); },
  leaderboard: (type = 'overall', metric = 'mostRuns', season = '') => { const query = new URLSearchParams({ type, metric, limit: '200' }); if (season) query.set('season', season); return request(`/leaderboards?${query}`); },
  register: (payload) => request('/registrations', { method: 'POST', body: jsonBody(payload) }),
  groundRegistrations: () => request('/ground/registrations'),

  auctionSummary: () => request('/auction/summary'),
  auctionPlayers: (status = '', search = '', key = '') => {
    const query = new URLSearchParams();
    if (status) query.set('status', status);
    if (search) query.set('search', search);
    const queryString = query.toString();
    return request(`/auction/players${queryString ? `?${queryString}` : ''}`, { headers: key ? adminHeaders(key) : {} });
  },
  auctionEvents: (key) => request('/auction/events', { headers: key ? adminHeaders(key) : {} }),
  nominatePlayer: (payload, key) => request('/auction/nominate', { method: 'POST', headers: adminHeaders(key), body: jsonBody(payload) }),
  sellPlayer: (payload, key) => request('/auction/sell', { method: 'POST', headers: adminHeaders(key), body: jsonBody(payload) }),
  markPlayerUnsold: (payload, key) => request('/auction/mark-unsold', { method: 'POST', headers: adminHeaders(key), body: jsonBody(payload) }),
  updateAuctionSettings: (payload, key) => request('/auction/settings', { method: 'PATCH', headers: adminHeaders(key), body: jsonBody(payload) })
};
