import { useCallback, useEffect, useState } from 'react';
import { errorMessage } from '../api';
import { fetchStaffQuestionnaires } from './questionnaireApi';

// Loads the questionnaire state of one request. A failed (or disabled) API leaves `info` null so the rest of the drawer is unaffected.
export function useQuestionnaires(apiUrl, id) {
  const [info, setInfo] = useState(null);
  const [error, setError] = useState('');
  const [tick, setTick] = useState(0);
  useEffect(() => {
    let alive = true;
    fetchStaffQuestionnaires(apiUrl, id)
      .then(data => { if (alive) { setInfo(data); setError(''); } })
      .catch(err => { if (alive) { setInfo(null); setError(err.response?.status === 503 ? '' : errorMessage(err, 'Анкетын мэдээлэл ачаалж чадсангүй.')); } });
    return () => { alive = false; };
  }, [apiUrl, id, tick]);
  const reload = useCallback(() => setTick(value => value + 1), []);
  return { info, error, reload };
}
