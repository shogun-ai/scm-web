import axios from 'axios';
import { API_URL, getAuthHeaders } from '../api';

const root = apiUrl => apiUrl || API_URL;
const auth = () => ({ headers: getAuthHeaders() });
const data = promise => promise.then(response => response.data);

// ---- public (token link, no login) ----
const publicBase = (apiUrl, token) => `${root(apiUrl)}/api/loan-questionnaire/${encodeURIComponent(token)}`;
export const fetchPublicQuestionnaire = (apiUrl, token) => data(axios.get(publicBase(apiUrl, token), { timeout: 15000 }));
export const saveQuestionnaireDraft = (apiUrl, token, answers) => data(axios.post(`${publicBase(apiUrl, token)}/draft`, { answers }, { timeout: 20000 }));
export const submitQuestionnaire = (apiUrl, token, answers, confirmed) => data(axios.post(`${publicBase(apiUrl, token)}/submit`, { answers, confirmed }, { timeout: 30000 }));

// ---- staff ----
const staffBase = (apiUrl, id) => `${root(apiUrl)}/api/loan-tasks/${encodeURIComponent(id)}/questionnaire`;
export const fetchStaffQuestionnaires = (apiUrl, id) => data(axios.get(staffBase(apiUrl, id), auth()));
export const fetchQuestionnairePreview = (apiUrl, id, formType) => data(axios.get(`${staffBase(apiUrl, id)}/preview`, { ...auth(), params: { formType } }));
export const createQuestionnaireLink = (apiUrl, id, formType) => data(axios.post(staffBase(apiUrl, id), { formType }, auth()));
export const fetchQuestionnairePrefill = (apiUrl, id, formType) => data(axios.get(`${staffBase(apiUrl, id)}/prefill`, { ...auth(), params: formType ? { formType } : {} }));
