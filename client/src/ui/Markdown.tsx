import { Fragment, type ReactNode } from 'react';

// Just enough Markdown for the Privacy and House rules texts: # and ## headings, paragraphs (a single
// line break stays a line break), "- " and "1. " lists, **bold** and _italic_. E-mail addresses become
// mailto links. No HTML is ever read from the text (React escapes it).

const EMAIL = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g;

/** Inline text: **bold**, _italic_ and e-mail links. */
function inline(text: string, key: string): ReactNode[] {
    const out: ReactNode[] = [];
    const re = /\*\*(.+?)\*\*|(?<![\w])_(.+?)_(?![\w])/g;
    let last = 0;
    let n = 0;
    for (const m of text.matchAll(re)) {
        if (m.index > last) out.push(...links(text.slice(last, m.index), `${key}-${n++}`));
        if (m[1] !== undefined) out.push(<strong key={`${key}-${n++}`}>{links(m[1], `${key}-b${n}`)}</strong>);
        else out.push(<em key={`${key}-${n++}`}>{links(m[2]!, `${key}-i${n}`)}</em>);
        last = m.index + m[0].length;
    }
    if (last < text.length) out.push(...links(text.slice(last), `${key}-${n}`));
    return out;
}

function links(text: string, key: string): ReactNode[] {
    const out: ReactNode[] = [];
    let last = 0;
    let n = 0;
    for (const m of text.matchAll(EMAIL)) {
        if (m.index > last) out.push(text.slice(last, m.index));
        out.push(<a key={`${key}-m${n++}`} href={`mailto:${m[0]}`}>{m[0]}</a>);
        last = m.index + m[0].length;
    }
    if (last < text.length) out.push(text.slice(last));
    return out;
}

/** The Markdown as React elements. The first # heading is left out when `skipTitle` (the page shows its own). */
export function Markdown({ text, skipTitle = false }: { text: string; skipTitle?: boolean }) {
    const blocks = text.replace(/\r\n/g, '\n').split(/\n{2,}/).map((b) => b.trim()).filter(Boolean);
    let titleSkipped = !skipTitle;
    return (
        <>
            {blocks.map((block, i) => {
                const key = `b${i}`;
                const lines = block.split('\n');
                if (/^# /.test(block)) {
                    if (!titleSkipped) { titleSkipped = true; return null; }
                    return <h2 key={key}>{inline(block.slice(2), key)}</h2>;
                }
                if (/^## /.test(block)) return <h3 key={key}>{inline(block.slice(3), key)}</h3>;
                if (lines.every((l) => /^- /.test(l))) {
                    return <ul key={key}>{lines.map((l, j) => <li key={j}>{inline(l.slice(2), `${key}-${j}`)}</li>)}</ul>;
                }
                if (lines.every((l) => /^\d+\. /.test(l))) {
                    return <ol key={key}>{lines.map((l, j) => <li key={j}>{inline(l.replace(/^\d+\. /, ''), `${key}-${j}`)}</li>)}</ol>;
                }
                return (
                    <p key={key}>
                        {lines.map((l, j) => (
                            <Fragment key={j}>{j > 0 && <br />}{inline(l, `${key}-${j}`)}</Fragment>
                        ))}
                    </p>
                );
            })}
        </>
    );
}
