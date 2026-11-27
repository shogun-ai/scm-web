import { useEffect, useState } from 'react';
import axios from 'axios';

// Company news = posts created by SCM admins only (isCustom). Scraped external feeds are not shown.
// One shared request per page load so the nav, dock, home section and /blog page agree.
const NEWS_URL = `${window.location.hostname === 'localhost' ? 'http://localhost:5000' : 'https://scm-okjs.onrender.com'}/api/blogs?isCustom=true`;
let shared = null;

const load = (force = false) => {
  if (!shared || force) {
    shared = axios.get(NEWS_URL, { timeout: 15000 })
      .then(response => ({ status: 'done', posts: (Array.isArray(response.data) ? response.data : []).filter(post => post && typeof post === 'object' && post.isCustom !== false && post.title) }))
      .catch(() => ({ status: 'error', posts: [] }));
  }
  return shared;
};

export function useNews() {
  const [state, setState] = useState({ status: 'loading', posts: [] });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let alive = true;
    load(attempt > 0).then(result => { if (alive) setState(result); });
    return () => { alive = false; };
  }, [attempt]);
  const retry = () => { setState({ status: 'loading', posts: [] }); setAttempt(value => value + 1); };
  return { ...state, retry };
}
