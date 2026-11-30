// Shared display helpers for the public news list and article page.
export const dateOf = value => {
    const date = value ? new Date(value) : null;
    return date && !Number.isNaN(date.getTime()) ? date.toLocaleDateString('mn-MN') : 'Саяхан';
};

export const typeLabel = post => (post?.type === 'education' ? 'Санхүүгийн боловсрол' : post?.type === 'news' ? 'Мэдээ' : 'Компанийн мэдээ');

// Plain-text body -> trimmed non-empty paragraphs (rendered as text nodes, never as HTML).
export const paragraphsOf = value => String(value || '').split(/\n+/).map(part => part.trim()).filter(Boolean);

// A line without terminal punctuation that is short reads as a sub-heading in AI-written articles.
export const isHeadingLine = line => line.length <= 90 && !/[.!?…:,;]$/.test(line);
