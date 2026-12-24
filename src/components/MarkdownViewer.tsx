import ReactMarkdown, { type Components } from 'react-markdown';
import remarkGfm from 'remark-gfm';
import type { OkfBundle, OkfDocument } from '../okf/types';
import { resolveBundlePath } from '../okf/utils';

interface MarkdownViewerProps {
  doc: OkfDocument;
  bundle: OkfBundle;
  onNavigate: (path: string) => void;
}

export function MarkdownViewer({ doc, bundle, onNavigate }: MarkdownViewerProps) {
  const components: Components = {
    a: ({ href, children, ...props }) => {
      if (!href) {
        return <span>{children}</span>;
      }

      // Preserve in-document fragment links (e.g., footnote jumps and backrefs)
      if (href.startsWith('#')) {
        return (
          <a href={href} {...props}>
            {children}
          </a>
        );
      }

      const res = resolveBundlePath(href, doc.path);

      if (res.isExternal) {
        return (
          <a href={href} target="_blank" rel="noopener noreferrer" {...props}>
            {children}
          </a>
        );
      }

      // Never allow traversal outside the okf/ bundle root
      if (res.escapesRoot || res.decodeError || !res.resolvedPath) {
        return (
          <a
            href="#blocked"
            data-broken="true"
            title={
              res.escapesRoot
                ? 'Blocked: link resolves outside the okf/ bundle root'
                : 'Unresolvable bundle link'
            }
            onClick={(e) => e.preventDefault()}
            {...props}
          >
            {children}
          </a>
        );
      }

      const targetExists = bundle.byPath.has(res.resolvedPath);
      if (!targetExists) {
        return (
          <a
            href={`#${encodeURIComponent(res.resolvedPath)}`}
            data-broken="true"
            title={`Target not found in bundle: ${res.resolvedPath}`}
            onClick={(e) => e.preventDefault()}
            {...props}
          >
            {children}
          </a>
        );
      }

      return (
        <a
          href={`#${encodeURIComponent(res.resolvedPath)}`}
          onClick={(e) => {
            e.preventDefault();
            onNavigate(res.resolvedPath!);
          }}
          title={`Open ${res.resolvedPath}`}
          {...props}
        >
          {children}
        </a>
      );
    },
    table: ({ children, ...props }) => (
      <div className="overflow-x-auto my-5">
        <table {...props}>{children}</table>
      </div>
    ),
  };

  return (
    <article className="rounded-lg border border-slate-200 bg-white px-6 py-7 sm:px-9 sm:py-8">
      <div className="okf-prose">
        <ReactMarkdown remarkPlugins={[remarkGfm]} components={components}>
          {doc.body}
        </ReactMarkdown>
      </div>
    </article>
  );
}
