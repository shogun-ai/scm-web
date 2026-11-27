import React, { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import axios from 'axios';

const INITIAL_OPTIONS = ['Зээл', 'Итгэлцэл', 'Тооцоолуур', 'Холбоо барих'];
const DEFAULT_MENU_CARDS = [
  {
    id: 'products',
    title: 'Бүтээгдэхүүн',
    subtitle: 'Зээл, итгэлцэл болон бусад үйлчилгээ',
    imageUrl: 'https://images.unsplash.com/photo-1554224155-6726b3ff858f?auto=format&fit=crop&w=900&q=80',
    command: 'products'
  },
  {
    id: 'repayment',
    title: 'Эргэн төлөлт',
    subtitle: 'Зээлийн тооцоолол болон төлөлтийн мэдээлэл',
    imageUrl: 'https://images.unsplash.com/photo-1554224154-26032ffc0d07?auto=format&fit=crop&w=900&q=80',
    command: 'repayment'
  },
  {
    id: 'contact',
    title: 'Холбоо барих',
    subtitle: 'Утас, имэйл, байршлын мэдээлэл',
    imageUrl: 'https://images.unsplash.com/photo-1516321318423-f06f85e504b3?auto=format&fit=crop&w=900&q=80',
    command: 'contact'
  }
];

const createInitialMessage = () => ({
  role: 'ai',
  text: 'Сайн байна уу? Та дараах сонголтуудаас сонгож үйлчилгээгээ авна уу.',
  options: [],
  cards: DEFAULT_MENU_CARDS
});

const createSessionId = () => (
  window.crypto && typeof window.crypto.randomUUID === 'function'
    ? window.crypto.randomUUID()
    : `scm_${Date.now()}_${Math.random().toString(16).slice(2)}`
);

const readStoredSessionId = () => {
  try {
    return localStorage.getItem('scm_chat_session');
  } catch {
    return null;
  }
};

const writeStoredSessionId = (sid) => {
  try {
    localStorage.setItem('scm_chat_session', sid);
  } catch {
    // Some browsers block storage; keep the in-memory session instead.
  }
};

const isLocal = window.location.hostname === 'localhost';
const API_BASE_URL = isLocal ? 'http://localhost:5000' : 'https://scm-okjs.onrender.com';
const WEB_BASE_URL = isLocal ? 'http://localhost:5173' : 'https://www.scm.mn';

const OPTION_COMMANDS = {
  Зээл: 'loan',
  Итгэлцэл: 'trust',
  Тооцоолуур: 'calculator',
  'Холбоо барих': 'contact',
  'Үндсэн цэс': 'menu',
  'Автомашины зээл': 'car_loan',
  'Хэрэглээний зээл': 'consumer_loan',
  'Кредит карт': 'credit_card',
  'Бизнесийн зээл': 'business_loan',
  'Үл хөдлөх барьцаалсан зээл': 'real_estate_loan',
  'Шугмын зээл': 'line_loan',
  'Зээлийн тооцоолуур': 'loan_calc',
  'Итгэлцлийн тооцоолуур': 'trust_calc',
  Иргэн: 'individual',
  Байгууллага: 'company',
  'Бүрдүүлэх баримт бичиг': 'documents',
  Тооцоолол: 'calculate',
  'Тооцоолол хийх': 'calculate',
  'Онлайн хүсэлт өгөх': 'online_request',
  Буцах: 'back',
  Үгүй: 'no'
};

const toAbsoluteUrl = (url = '') => {
  const value = String(url || '').trim();
  if (!value) return '';
  if (/^https?:\/\//i.test(value)) return value;
  if (value.startsWith('/')) return `${WEB_BASE_URL}${value}`;
  return `${WEB_BASE_URL}/${value}`;
};

const ChatBotWidget = () => {
  const [input, setInput] = useState('');
  const [isOpen, setIsOpen] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [messages, setMessages] = useState([createInitialMessage()]);
  const [hasNodes, setHasNodes] = useState(false);
  const sessionIdRef = useRef(null);
  const messagesEndRef = useRef(null);

  const ensureSessionId = (forceNew = false) => {
    let sid = forceNew ? null : sessionIdRef.current || readStoredSessionId();

    if (!sid) {
      sid = createSessionId();
      writeStoredSessionId(sid);
    }

    sessionIdRef.current = sid;
    return sid;
  };

  useEffect(() => {
    ensureSessionId();
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    const loadCards = async () => {
      if (await loadNode('restart', null, { replace: true, silent: true })) return;
      try {
        const sid = ensureSessionId();
        const res = await axios.post(
          `${API_BASE_URL}/api/chat`,
          { sessionId: sid, message: 'menu', history: [] },
          { headers: { 'x-session-id': sid } }
        );
        setMessages([{
          role: 'ai',
          text: res.data?.reply || createInitialMessage().text,
          options: [],
          cards: res.data?.cards?.length ? res.data.cards : DEFAULT_MENU_CARDS
        }]);
      } catch (error) {
        console.warn('ChatBot menu load failed:', error?.message);
      }
    };
    if (messages.length === 1 && messages[0]?.cards?.length) loadCards();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  useEffect(() => {
    if (isOpen) {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [isOpen, messages]);

  const resetChat = async () => {
    ensureSessionId(true);
    setMessages([createInitialMessage()]);
    setInput('');
    setIsLoading(false);
    await loadNode('restart', null, { replace: true, silent: true });
  };

  const navigateInternal = (path) => {
    window.history.pushState({ path }, '', path);
    window.dispatchEvent(new PopStateEvent('popstate', { state: { path } }));
    setIsOpen(false);
  };

  // D23: the chatbot never collects applications; every apply action opens the web form tagged with the chat channel.
  const navigateToLoanRequest = (productKey) => {
    let path = '/loan-request?source=webchat';
    if (productKey === 'trust') path = '/trust-request?source=webchat';
    else if (productKey && typeof productKey === 'string') path = `/loan-request?product=${encodeURIComponent(productKey)}&source=webchat`;
    navigateInternal(path);
  };

  // Backend node (D19): {text, cards:[{title, subtitle, imageUrl, buttons}], quickReplies:[{title, payload}]}
  const loadNode = async (nodeId, displayTitle, { replace = false, silent = false } = {}) => {
    if (!replace && isLoading) return false;
    if (displayTitle) setMessages((prev) => [...prev, { role: 'user', text: displayTitle }]);
    if (!silent) setIsLoading(true);
    try {
      const res = await axios.get(`${API_BASE_URL}/api/bot/node/${encodeURIComponent(nodeId)}`, { timeout: 15000 });
      const node = res.data?.node && typeof res.data.node === 'object' ? res.data.node : res.data;
      if (!node || typeof node !== 'object' || (!node.text && !Array.isArray(node.cards) && !Array.isArray(node.quickReplies))) {
        throw new Error('empty node');
      }
      const cards = (Array.isArray(node.cards) ? node.cards : []).map((card) => ({ ...card, nodeCard: true }));
      // D21: post view sends a node-level image; show it as a leading image card.
      if (node.imageUrl && !cards.length) cards.push({ id: 'node-image', title: '', imageUrl: node.imageUrl, buttons: [], nodeCard: true });
      const quickReplies = (Array.isArray(node.quickReplies) ? node.quickReplies : []).filter((q) => q && q.title && q.payload);
      const nodeButtons = (Array.isArray(node.buttons) ? node.buttons : []).filter((b) => b && b.title && (b.kind === 'call' ? /^\+976\d{8}$/.test(String(b.phone || '')) : (b.payload || b.url))).slice(0, 3);
      const next = { role: 'ai', text: String(node.text || ''), options: [], cards, quickReplies, nodeButtons, fromNode: true };
      setMessages((prev) => (replace ? [next] : [...prev, next]));
      setHasNodes(true);
      return true;
    } catch (error) {
      console.warn('ChatBot node load failed:', error?.message);
      if (!silent) {
        setMessages((prev) => [...prev, {
          role: 'ai',
          text: 'Уучлаарай, мэдээллийг ачаалж чадсангүй. Дахин оролдоно уу.',
          options: ['Үндсэн цэс']
        }]);
      }
      return false;
    } finally {
      if (!silent) setIsLoading(false);
    }
  };

  const handlePayload = (payload, title) => {
    const value = String(payload || '');
    if (value.startsWith('apply:post:')) {
      navigateToLoanRequest();
      return;
    }
    if (value.startsWith('apply:')) {
      navigateToLoanRequest(value.slice('apply:'.length).split(':post:')[0]); // apply:<productKey>[:post:<id>]
      return;
    }
    loadNode(value, title);
  };

  const handleBotButton = (button) => {
    if (!button) return;
    if (button.kind === 'call') {
      if (/^\+976\d{8}$/.test(String(button.phone || ''))) window.location.href = `tel:${button.phone}`;
      return;
    }
    if (button.kind === 'url' || (button.url && !button.payload)) {
      const raw = String(button.url || '').trim();
      if (!raw) return;
      try {
        const parsed = new URL(raw, WEB_BASE_URL);
        const sameSite = ['www.scm.mn', 'scm.mn'].includes(parsed.hostname) || parsed.origin === WEB_BASE_URL;
        if (sameSite && /^https?:$/.test(parsed.protocol)) {
          navigateInternal(`${parsed.pathname}${parsed.search}${parsed.hash}`);
          return;
        }
        if (/^https?:$/.test(parsed.protocol)) window.open(parsed.href, '_blank', 'noopener,noreferrer');
      } catch {
        // Invalid URL: ignore.
      }
      return;
    }
    handlePayload(button.payload, button.title);
  };

  const navigateToProduct = (productUrl) => {
    const target = toAbsoluteUrl(productUrl);
    const path = target.startsWith(WEB_BASE_URL) ? target.replace(WEB_BASE_URL, '') || '/' : target;
    if (/^https?:\/\//i.test(path)) {
      window.open(path, '_blank', 'noopener,noreferrer');
      return;
    }
    window.history.pushState({ path }, '', path);
    window.dispatchEvent(new PopStateEvent('popstate', { state: { path } }));
    setIsOpen(false);
  };

  const sendMessage = async (textToSend = input, displayText = textToSend) => {
    const messageText = String(textToSend || '').trim();
    if (!messageText || isLoading) return;

    const userMsg = { role: 'user', text: String(displayText || messageText).trim() };
    const nextMessages = [...messages, userMsg];

    setMessages(nextMessages);
    setInput('');
    setIsLoading(true);

    try {
      const chatHistory = nextMessages.slice(-20).map((message) => ({
        role: message.role === 'ai' ? 'assistant' : 'user',
        content: message.text
      }));

      const sid = ensureSessionId();
      const res = await axios.post(
        `${API_BASE_URL}/api/chat`,
        {
          sessionId: sid,
          message: messageText,
          history: chatHistory
        },
        {
          headers: {
            'x-session-id': sid
          }
        }
      );

      const aiReply = res.data?.reply ?? '';
      const optionsMatch = aiReply.match(/\[OPTIONS:\s*(.*?)\]/i);
      const actionMatch = aiReply.match(/\[ACTION:\s*(.*?)\]/i);
      const cleanText = [optionsMatch?.[0], actionMatch?.[0]]
        .filter(Boolean)
        .reduce((text, token) => text.replace(token, ''), aiReply)
        .trim();
      const options = optionsMatch
        ? optionsMatch[1].split(',').map((option) => option.trim()).filter(Boolean)
        : [];

      setMessages((prev) => [...prev, {
        role: 'ai',
        text: cleanText,
        options,
        cards: res.data?.cards || [],
        productCard: res.data?.productCard || null
      }]);

      if (actionMatch?.[1]?.trim() === 'loan_request') {
        setTimeout(navigateToLoanRequest, 300);
      }
    } catch (error) {
      console.error('ChatBot error:', error);
      setMessages((prev) => [
        ...prev,
        {
          role: 'ai',
          text: 'Уучлаарай, чатбот түр саатлаа. Дахин оролдоно уу эсвэл холбоо барих товчийг ашиглаарай.',
          options: ['Холбоо барих', 'Үндсэн цэс']
        }
      ]);
    } finally {
      setIsLoading(false);
    }
  };

  const handleOptionClick = (option) => {
    const actions = {
      Залгах: () => { window.location.href = 'tel:75991919'; },
      'Имэйл илгээх': () => { window.location.href = 'mailto:info@scm.mn'; },
      'Газрын зураг': () => window.open('https://maps.google.com/?q=Misheel+City+M3+Tower', '_blank', 'noopener,noreferrer'),
      'Шинэ чат': () => resetChat(),
      'Онлайн хүсэлт өгөх': () => navigateToLoanRequest(),
      'Зээлийн хүсэлт нээх': () => navigateToLoanRequest()
    };

    if (actions[option]) {
      actions[option]();
      return;
    }
    if (option === 'Холбоо барих') { // D20: shared backend contact node
      loadNode('contact', option);
      return;
    }

    sendMessage(OPTION_COMMANDS[option] || option, option);
  };

  const handleCardClick = (card) => {
    if (!card) return;
    if (card.url || card.linkUrl) {
      navigateToProduct(card.url || card.linkUrl);
      return;
    }
    const command = card.command || card.title;
    if (command === 'call') {
      window.location.href = 'tel:75991919';
      return;
    }
    if (command === 'email') {
      window.location.href = 'mailto:info@scm.mn';
      return;
    }
    if (command === 'map') {
      window.open('https://maps.google.com/?q=Misheel+City+M3+Tower', '_blank', 'noopener,noreferrer');
      return;
    }
    if (command === 'contact') {
      loadNode('contact', card.title);
      return;
    }
    if (card.command === 'online_request') {
      navigateToLoanRequest();
      return;
    }
    if (card.productUrl && !card.command) {
      navigateToProduct(card.productUrl);
      return;
    }
    sendMessage(command, card.title);
  };

  return (
    <div className="fixed bottom-6 right-6 font-sans" style={{ zIndex: 10000 }}>
      {isOpen && (
        <div className="mb-4 flex h-[600px] w-[330px] flex-col overflow-hidden rounded-[2rem] border border-gray-100 bg-white shadow-2xl duration-300 animate-in fade-in slide-in-from-bottom-8 md:w-[400px]">
          <div className="bg-gradient-to-br from-[var(--ink)] via-[var(--ink)] to-[var(--accent-ink)] p-6 text-white">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="relative">
                  <div className="flex h-10 w-10 items-center justify-center rounded-full bg-white/20 backdrop-blur-md">
                    <span className="text-xl">💼</span>
                  </div>
                  <div className="absolute bottom-0 right-0 h-3 w-3 rounded-full border-2 border-white bg-green-400" />
                </div>
                <div>
                  <h3 className="text-sm font-bold tracking-tight">FinExpert</h3>
                  <p className="text-[10px] text-green-200">Онлайн байна</p>
                </div>
              </div>

              <button onClick={() => setIsOpen(false)} aria-label="Чатыг хаах" className="rounded text-white/70 transition-colors hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-white">
                <svg aria-hidden="true" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24">
                  <path d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>

            <div className="mt-4 flex flex-wrap gap-2">
              {!hasNodes && (
                <button
                  onClick={() => sendMessage('menu', 'Үндсэн цэс')}
                  disabled={isLoading}
                  className="rounded-full bg-white/15 px-3 py-1.5 text-[11px] font-semibold text-white transition hover:bg-white/25 focus:outline-none focus-visible:ring-2 focus-visible:ring-white disabled:opacity-60"
                >
                  Үндсэн цэс
                </button>
              )}
              <button
                onClick={() => loadNode('language', 'Хэл / Language')}
                disabled={isLoading}
                className="rounded-full bg-white/15 px-3 py-1.5 text-[11px] font-semibold text-white transition hover:bg-white/25 focus:outline-none focus-visible:ring-2 focus-visible:ring-white disabled:opacity-60"
              >
                Хэл / Language
              </button>
              <a
                href="https://m.me/Solongo.Capital"
                target="_blank"
                rel="noopener noreferrer"
                className="rounded-full bg-white/15 px-3 py-1.5 text-[11px] font-semibold text-white transition hover:bg-white/25 focus:outline-none focus-visible:ring-2 focus-visible:ring-white"
              >
                Messenger-ээр үргэлжлүүлэх
              </a>
              <button
                onClick={resetChat}
                disabled={isLoading}
                className="rounded-full bg-white px-3 py-1.5 text-[11px] font-semibold text-[color:var(--ink)] transition hover:bg-slate-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-white disabled:opacity-60"
              >
                Дахин эхлүүлэх
              </button>
            </div>
          </div>

          <div role="log" aria-live="polite" aria-relevant="additions" aria-label="Чатын харилцан яриа" className="flex-1 space-y-6 overflow-y-auto bg-slate-50/50 p-5">
            {messages.map((message, index) => (
              <div
                key={index}
                className={`flex animate-in slide-in-from-bottom-2 ${message.role === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                <div className={`max-w-[85%] ${message.role === 'user' ? 'order-1' : 'order-2'}`}>
                  <div
                    className={`rounded-3xl p-4 text-[13px] leading-relaxed shadow-sm ${
                      message.role === 'user'
                        ? 'rounded-tr-none bg-[color:var(--ink)] text-white'
                        : 'rounded-tl-none border border-gray-100 bg-white text-gray-700'
                    }`}
                  >
                    {String(message.text || '').split('\n').map((line, lineIndex) => (
                      <p
                        key={lineIndex}
                        className={`mb-1 ${line.includes(':') && message.role !== 'user' ? 'font-bold text-[color:var(--ink)]' : ''}`}
                      >
                        {line.replace(/\*\*/g, '')}
                      </p>
                    ))}
                  </div>

                  {message.role === 'ai' && message.cards?.length > 0 && (
                    <div className="mt-3 -mr-10 flex max-w-[300px] gap-3 overflow-x-auto pb-2 pr-8 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden md:max-w-[350px]">
                      {message.cards.map((card, cardIndex) => (
                        <div
                          key={card.id || `${card.title}-${cardIndex}`}
                          className="min-w-[185px] overflow-hidden rounded-2xl border border-gray-100 bg-white text-left shadow-sm transition hover:-translate-y-0.5 hover:shadow-md active:scale-[0.98]"
                        >
                          {card.nodeCard ? (
                            card.imageUrl && (
                              <img
                                src={toAbsoluteUrl(card.imageUrl)}
                                alt=""
                                className="h-24 w-full object-cover"
                                loading="lazy"
                              />
                            )
                          ) : (
                          <button onClick={() => handleCardClick(card)} className="w-full text-left">
                            {card.imageUrl && (
                              <img
                                src={toAbsoluteUrl(card.imageUrl)}
                                alt={card.title || 'Сонголт'}
                                className="h-24 w-full object-cover"
                                loading="lazy"
                              />
                            )}
                          </button>
                          )}
                          <div className="space-y-3 p-3">
                            {card.nodeCard ? (
                              <div>
                                {card.title && <h4 className="text-[13px] font-bold text-[color:var(--ink)]">{card.title}</h4>}
                                {card.subtitle && (
                                  <p className="mt-1 line-clamp-3 text-[11px] leading-relaxed text-slate-600">
                                    {String(card.subtitle).replace(/\*\*/g, '')}
                                  </p>
                                )}
                                {card.text && (
                                  <p className="mt-1 whitespace-pre-line text-[11px] leading-relaxed text-slate-700">
                                    {String(card.text).replace(/\*\*/g, '')}
                                  </p>
                                )}
                              </div>
                            ) : (
                            <button onClick={() => handleCardClick(card)} className="w-full text-left">
                            <h4 className="text-[13px] font-bold text-[color:var(--ink)]">{card.title}</h4>
                            {card.subtitle && (
                              <p className="mt-1 line-clamp-2 text-[11px] leading-relaxed text-slate-600">
                                {String(card.subtitle).replace(/\*\*/g, '')}
                              </p>
                            )}
                            </button>
                            )}
                            {Array.isArray(card.buttons) && card.buttons.length > 0 && (
                              <div className="grid gap-2">
                                {card.buttons.slice(0, 3).map((button, buttonIndex) => (
                                  <button
                                    key={`${button.title}-${buttonIndex}`}
                                    onClick={() => (card.nodeCard ? handleBotButton(button) : handleCardClick({ ...button, title: button.title }))}
                                    className="rounded-xl bg-slate-100 px-3 py-2 text-[11px] font-bold text-[color:var(--ink)] transition hover:bg-[color:var(--ink)] hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--ink)]"
                                  >
                                    {button.title}
                                  </button>
                                ))}
                              </div>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {message.role === 'ai' && message.productCard && (
                    <div className="mt-3 overflow-hidden rounded-2xl border border-gray-100 bg-white shadow-sm">
                      {message.productCard.imageUrl && (
                        <img
                          src={toAbsoluteUrl(message.productCard.imageUrl)}
                          alt={message.productCard.title || 'Солонго Капитал'}
                          className="h-28 w-full object-cover"
                          loading="lazy"
                        />
                      )}
                      <div className="space-y-3 p-3">
                        <div>
                          <h4 className="text-[13px] font-bold text-[color:var(--ink)]">{message.productCard.title}</h4>
                          {message.productCard.subtitle && (
                            <p className="mt-1 line-clamp-2 text-[11px] leading-relaxed text-slate-600">
                              {message.productCard.subtitle.replace(/\*\*/g, '')}
                            </p>
                          )}
                        </div>
                        <div className="grid grid-cols-3 gap-2">
                          <button
                            onClick={() => sendMessage('documents', 'Материал')}
                            className="rounded-xl border border-[color:var(--ink)] px-2 py-2 text-[10px] font-bold text-[color:var(--ink)] transition hover:bg-[color:var(--ink)] hover:text-white"
                          >
                            Материал
                          </button>
                          <button
                            onClick={navigateToLoanRequest}
                            className="rounded-xl bg-[color:var(--ink)] px-2 py-2 text-[10px] font-bold text-white transition hover:bg-[color:var(--ink-hover)]"
                          >
                            Хүсэлт
                          </button>
                          <button
                            onClick={() => navigateToProduct(message.productCard.productUrl)}
                            className="rounded-xl border border-[color:var(--ink)] px-2 py-2 text-[10px] font-bold text-[color:var(--ink)] transition hover:bg-[color:var(--ink)] hover:text-white"
                          >
                            Дэлгэрэнгүй
                          </button>
                        </div>
                      </div>
                    </div>
                  )}

                  {message.role === 'ai' && message.nodeButtons?.length > 0 && (
                    <div className="mt-3 grid gap-2">
                      {message.nodeButtons.map((button, buttonIndex) => {
                        const cls = 'block rounded-xl bg-slate-100 px-3 py-2 text-center text-[11px] font-bold text-[color:var(--ink)] transition hover:bg-[color:var(--ink)] hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--ink)]';
                        return button.kind === 'call'
                          ? <a key={`${button.title}-${buttonIndex}`} href={`tel:${button.phone}`} className={cls}>{button.title}</a>
                          : <button key={`${button.title}-${buttonIndex}`} onClick={() => handleBotButton(button)} disabled={isLoading} className={cls}>{button.title}</button>;
                      })}
                    </div>
                  )}

                  {message.role === 'ai' && message.quickReplies?.length > 0 && (
                    <div className="mt-3 ml-1 flex flex-wrap gap-2">
                      {message.quickReplies.map((q, qIndex) => (
                        <button
                          key={`${q.payload}-${qIndex}`}
                          onClick={() => handlePayload(q.payload, q.title)}
                          disabled={isLoading}
                          className="rounded-full border border-[color:var(--ink)] bg-white px-4 py-2 text-[11px] font-bold text-[color:var(--ink)] shadow-sm transition-all hover:bg-[color:var(--ink)] hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--ink)] active:scale-95 disabled:opacity-60"
                        >
                          {q.title}
                        </button>
                      ))}
                    </div>
                  )}

                  {message.role === 'ai' && !message.cards?.length && message.options?.length > 0 && (
                    <div className="mt-3 ml-1 flex flex-wrap gap-2">
                      {message.options.map((option, optionIndex) => (
                        <button
                          key={optionIndex}
                          onClick={() => handleOptionClick(option)}
                          className="rounded-xl border border-[color:var(--ink)] bg-white px-4 py-2 text-[11px] font-bold text-[color:var(--ink)] shadow-sm transition-all hover:bg-[color:var(--ink)] hover:text-white active:scale-95"
                        >
                          {option}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ))}

            {isLoading && (
              <div className="ml-2 flex items-center gap-2">
                <div className="flex gap-1">
                  <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-gray-300" />
                  <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-gray-400 [animation-delay:0.2s]" />
                  <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-gray-300 [animation-delay:0.4s]" />
                </div>
              </div>
            )}

            <div ref={messagesEndRef} />
          </div>

          <div className="border-t border-gray-100 bg-white p-4">
            <div className="flex items-center gap-2 rounded-2xl bg-gray-100 px-4 py-1">
              <input
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && sendMessage()}
                disabled={isLoading}
                className="flex-1 bg-transparent py-3 text-sm outline-none disabled:opacity-50"
                placeholder="Асуултаа бичнэ үү..."
                aria-label="Асуултаа бичнэ үү"
              />
              <button
                onClick={() => sendMessage()}
                disabled={isLoading}
                aria-label="Илгээх"
                className="p-2 text-[color:var(--ink)] transition-transform hover:scale-110 disabled:opacity-30"
              >
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                  <line x1="22" y1="2" x2="11" y2="13" />
                  <polygon points="22 2 15 22 11 13 2 9 22 2" />
                </svg>
              </button>
            </div>
          </div>
        </div>
      )}

      <button
        onClick={() => setIsOpen(!isOpen)}
        aria-label={isOpen ? 'Чатыг хаах' : 'Чатыг нээх'}
        aria-expanded={isOpen}
        className="group rounded-full border-2 border-white/20 bg-gradient-to-tr from-[var(--ink)] to-[var(--accent-ink)] p-5 text-white shadow-[0_20px_50px_rgb(var(--glow-b-rgb)/0.3)] transition-all hover:scale-110 active:scale-90"
      >
        {isOpen ? (
          <svg width="24" height="24" fill="none" stroke="currentColor" strokeWidth="3" viewBox="0 0 24 24">
            <path d="M18 6L6 18M6 6l12 12" />
          </svg>
        ) : (
          <div className="relative">
            <svg width="28" height="28" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
              <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v10z" />
            </svg>
            <span className="absolute -top-1 -right-1 h-3 w-3 animate-pulse rounded-full border-2 border-white bg-red-500" />
          </div>
        )}
      </button>
    </div>
  );
};

// Админ хэсэг (/admin...) болон админ нэвтрэх (/login) хуудсанд олон нийтийн чатбот товчийг харуулахгүй.
// getSnapshot нь App-ийн re-render бүрт (pushState-ийн дараах) мөн popstate үед шинэчлэгдэнэ.
const subscribeLocation = onChange => {
  window.addEventListener('popstate', onChange);
  return () => window.removeEventListener('popstate', onChange);
};
const getPathname = () => window.location.pathname;

const ChatBot = () => {
  const pathname = useSyncExternalStore(subscribeLocation, getPathname, () => '/');
  if (pathname.startsWith('/admin') || pathname === '/login') return null;
  return <ChatBotWidget />;
};

export default ChatBot;
