import axios from 'axios';
import { errorMessage, getAuthHeaders } from '../../loanTask/api';

// "Солонго News" admin API (all routes are admin-only on the server): /api/admin/news/*
const call = (method, apiUrl, path, data, extra = {}) => axios({ method, url: `${apiUrl}/api/admin/news${path}`, data, headers: getAuthHeaders(), timeout: 30000, ...extra }).then(response => response.data);

export const CATEGORIES = ['Зээл', 'Хөрөнгийн зах зээл', 'Мөнгөний бодлого', 'Зохицуулалт', 'Эдийн засаг', 'Санхүүгийн боловсрол', 'Бусад'];
export const STATUS_LABELS = { pending: 'Хүлээгдэж буй', published: 'Нийтлэгдсэн', rejected: 'Татгалзсан', filtered: 'Шүүгдсэн' };
export const NOTE_LABELS = { off_topic: 'Сэдэвт таараагүй', irrelevant: 'Хамааралгүй/сурталчилгаа', ai_rejected: 'AI гаралт шалгалтад унасан', ai_error: 'AI алдаа', too_short: 'Текст богино', deleted: 'Админ устгасан' };
export const FB_LABELS = { none: 'Нийтлээгүй', posting: 'Нийтэлж байна', posted: 'Нийтэлсэн', failed: 'Амжилтгүй', skipped: 'Алгассан', unknown: 'Шалгах шаардлагатай' };

export const fetchOverview = apiUrl => call('get', apiUrl, '/overview');
export const fetchItems = (apiUrl, params) => call('get', apiUrl, '/items', undefined, { params });
export const saveItem = (apiUrl, id, body) => call('put', apiUrl, `/items/${id}`, body);
export const actOnItem = (apiUrl, id, action) => call('post', apiUrl, `/items/${id}/${action}`, {});
export const retryFacebook = (apiUrl, id) => call('post', apiUrl, `/items/${id}/facebook`, {});
export const resolveFacebook = (apiUrl, id, action) => call('post', apiUrl, `/items/${id}/facebook/resolve`, { action });
export const deleteItem = (apiUrl, id) => call('delete', apiUrl, `/items/${id}`);
export const fetchSettings = apiUrl => call('get', apiUrl, '/settings');
export const saveSettings = (apiUrl, settings) => call('put', apiUrl, '/settings', settings);
export const startFetch = apiUrl => call('post', apiUrl, '/fetch', {});
export const generateDraft = (apiUrl, topic) => call('post', apiUrl, '/education', { topic }, { timeout: 120000 });
export const fetchLegacyBlogCount = apiUrl => call('get', apiUrl, '/legacy-blogs');
export const purgeLegacyBlogs = (apiUrl, confirm) => call('post', apiUrl, '/legacy-blogs/purge', { confirm });
export { errorMessage };
