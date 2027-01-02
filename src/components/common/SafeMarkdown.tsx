import React, { useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { Check, Copy } from 'lucide-react';

interface SafeMarkdownProps {
  content: string;
  className?: string;
}

/**
 * Normalizes malformed Markdown artifacts (empty **** tokens, jammed #### headers)
 * without destroying legitimate headings, tables, bold/italic, math symbols, or code blocks.
 */
function normalizeMarkdownArtifacts(raw: string): string {
  if (!raw) return '';
  let out = raw.replace(/\r\n/g, '\n');

  const codeBlocks: string[] = [];
  out = out.replace(/```[\s\S]*?```/g, (block) => {
    const idx = codeBlocks.length;
    codeBlocks.push(block);
    return `@@KRR_MD_CODE_${idx}@@`;
  });

  out = out.replace(/\*{4,}/g, '');
  out = out.replace(/\*\*\s+\*\*/g, '');
  out = out.replace(/^(#{1,6})([^\s#])/gm, '$1 $2');
  out = out.replace(/\n{4,}/g, '\n\n\n');

  out = out.replace(/@@KRR_MD_CODE_(\d+)@@/g, (_m, i) => codeBlocks[Number(i)] || '');
  return out;
}

function isSafeHref(href?: string): boolean {
  if (!href) return false;
  const trimmed = href.trim();
  if (trimmed.startsWith('/') || trimmed.startsWith('#')) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:' || parsed.protocol === 'mailto:';
  } catch {
    return false;
  }
}

const CodeBlock: React.FC<{ language?: string; code: string }> = ({ language, code }) => {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      // Clipboard unavailable
    }
  };

  return (
    <div className="my-2.5 rounded-xl overflow-hidden border border-slate-800 bg-slate-950 text-slate-100">
      <div className="flex items-center justify-between px-3 py-1.5 bg-slate-900 border-b border-slate-800 text-[10px] text-slate-400">
        <span className="font-mono uppercase tracking-wide">{language || 'code'}</span>
        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex items-center gap-1 hover:text-white cursor-pointer"
        >
          {copied ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
          <span>{copied ? 'Copied' : 'Copy'}</span>
        </button>
      </div>
      <pre className="p-3 overflow-x-auto text-[11px] leading-relaxed font-mono">
        <code>{code}</code>
      </pre>
    </div>
  );
};

/**
 * Secure Markdown renderer using react-markdown + remark-gfm.
 * Raw HTML is strictly disabled (no rehype-raw, no dangerouslySetInnerHTML).
 */
export const SafeMarkdown: React.FC<SafeMarkdownProps> = ({ content, className = '' }) => {
  const cleaned = normalizeMarkdownArtifacts(content);

  return (
    <div className={`text-xs leading-relaxed text-slate-800 space-y-2 break-words ${className}`}>
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        skipHtml
        components={{
          h1: ({ children }) => (
            <h1 className="text-sm font-extrabold text-slate-950 pt-2 pb-1 border-b border-slate-200">{children}</h1>
          ),
          h2: ({ children }) => (
            <h2 className="text-[13px] font-bold text-slate-900 pt-2 pb-0.5">{children}</h2>
          ),
          h3: ({ children }) => (
            <h3 className="text-xs font-bold text-slate-900 pt-1.5">{children}</h3>
          ),
          h4: ({ children }) => (
            <h4 className="text-xs font-semibold text-slate-800 pt-1">{children}</h4>
          ),
          h5: ({ children }) => (
            <h5 className="text-xs font-semibold text-slate-800 pt-1">{children}</h5>
          ),
          h6: ({ children }) => (
            <h6 className="text-[11px] font-semibold uppercase tracking-wide text-slate-600 pt-1">{children}</h6>
          ),
          p: ({ children }) => <p className="text-xs leading-relaxed text-slate-700 my-1">{children}</p>,
          ul: ({ children }) => <ul className="list-disc pl-5 space-y-1 my-1.5 text-slate-700">{children}</ul>,
          ol: ({ children }) => <ol className="list-decimal pl-5 space-y-1 my-1.5 text-slate-700">{children}</ol>,
          li: ({ children }) => <li className="text-xs leading-relaxed">{children}</li>,
          strong: ({ children }) => <strong className="font-semibold text-slate-950">{children}</strong>,
          em: ({ children }) => <em className="italic text-slate-800">{children}</em>,
          blockquote: ({ children }) => (
            <blockquote className="border-l-2 border-indigo-400 bg-indigo-50/60 px-3 py-2 my-2 rounded-r-lg text-slate-700">
              {children}
            </blockquote>
          ),
          hr: () => <hr className="border-slate-200 my-3" />,
          table: ({ children }) => (
            <div className="my-2.5 overflow-x-auto rounded-lg border border-slate-200">
              <table className="w-full text-left border-collapse text-[11px]">{children}</table>
            </div>
          ),
          thead: ({ children }) => <thead className="bg-slate-100 text-slate-800 font-semibold">{children}</thead>,
          tbody: ({ children }) => <tbody className="divide-y divide-slate-200 bg-white">{children}</tbody>,
          tr: ({ children }) => <tr className="hover:bg-slate-50/60">{children}</tr>,
          th: ({ children }) => <th className="px-2.5 py-2 border-b border-slate-200 whitespace-nowrap">{children}</th>,
          td: ({ children }) => <td className="px-2.5 py-2 align-top text-slate-700">{children}</td>,
          a: ({ href, children }) =>
            isSafeHref(href) ? (
              <a
                href={href}
                target="_blank"
                rel="noopener noreferrer"
                className="text-indigo-700 underline hover:text-indigo-900"
              >
                {children}
              </a>
            ) : (
              <span>{children}</span>
            ),
          code: ({ className: codeClassName, children }) => {
            const raw = String(children ?? '').replace(/\n$/, '');
            const match = /language-([\w-]+)/.exec(codeClassName || '');
            const isBlock = Boolean(match) || raw.includes('\n');
            if (isBlock) {
              return <CodeBlock language={match?.[1]} code={raw} />;
            }
            return (
              <code className="px-1 py-0.5 rounded bg-slate-100 border border-slate-200 font-mono text-[11px] text-slate-800">
                {raw}
              </code>
            );
          },
          pre: ({ children }) => <>{children}</>,
        }}
      >
        {cleaned}
      </ReactMarkdown>
    </div>
  );
};
