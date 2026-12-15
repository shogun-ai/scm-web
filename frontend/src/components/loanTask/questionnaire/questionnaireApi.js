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
const reviewBase = (apiUrl, id, qid) => `${staffBase(apiUrl, id)}/${encodeURIComponent(qid)}`;
export const saveStaffQuestionnaireAnswers = (apiUrl, id, qid, answers, expectedRevision) => data(axios.patch(`${reviewBase(apiUrl, id, qid)}/answers`, { answers, expectedRevision }, auth()));
export const confirmStaffQuestionnaire = (apiUrl, id, qid, expectedRevision) => data(axios.post(`${reviewBase(apiUrl, id, qid)}/confirm`, { expectedRevision }, auth()));
export const unlockStaffQuestionnaire = (apiUrl, id, qid, expectedRevision) => data(axios.post(`${reviewBase(apiUrl, id, qid)}/unlock`, { expectedRevision }, auth()));
export const markQuestionnairePrinted = (apiUrl, id, qid) => data(axios.post(`${reviewBase(apiUrl, id, qid)}/printed`, {}, auth()));
export const returnStaffQuestionnaire = (apiUrl, id, qid, { note, keys, expectedRevision }) => data(axios.post(`${reviewBase(apiUrl, id, qid)}/return`, { note, keys, expectedRevision }, auth()));
export const fetchQuestionnaireSubmission = (apiUrl, id, qid, round) => data(axios.get(`${reviewBase(apiUrl, id, qid)}/submissions/${encodeURIComponent(round)}`, auth()));
