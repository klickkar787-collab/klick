import React from 'react';
import type { ManagedSitePageContent } from '../../types';
import { getCredentialFreeHttpsImageUrl } from '../../utils/safeImageUrl';

const paragraphs = (value: string): string[] =>
  value.split(/\n\s*\n/).map((part) => part.trim()).filter(Boolean);

const ContentText: React.FC<{ value: string }> = ({ value }) => {
  if (!value.trim()) return null;
  return (
    <div className="space-y-4">
      {paragraphs(value).map((part, index) => {
        const lines = part.split('\n');
        const heading = lines[0].startsWith('## ') ? lines.shift()!.replace(/^##\s*/, '') : '';
        const bodyLines = lines.filter(Boolean);
        const segments: Array<
          | { type: 'paragraph'; text: string }
          | { type: 'list'; items: string[] }
        > = [];
        for (const line of bodyLines) {
          if (line.startsWith('- ')) {
            const previous = segments[segments.length - 1];
            if (previous?.type === 'list') previous.items.push(line.slice(2));
            else segments.push({ type: 'list', items: [line.slice(2)] });
          } else {
            segments.push({ type: 'paragraph', text: line });
          }
        }
        return (
          <article key={index} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
            {heading && <h2 className="mb-3 text-base font-bold text-slate-900">{heading}</h2>}
            {segments.map((segment, segmentIndex) => segment.type === 'list'
              ? <ul key={segmentIndex} className="list-disc space-y-2 pl-5 text-sm leading-7 text-slate-600">{segment.items.map((item, itemIndex) => <li key={itemIndex}>{item}</li>)}</ul>
              : <p key={segmentIndex} className="mb-2 whitespace-pre-wrap text-sm leading-7 text-slate-600">{segment.text}</p>)}
          </article>
        );
      })}
    </div>
  );
};

export const ManagedPageContentView: React.FC<{ content?: ManagedSitePageContent; showHeroImage?: boolean; showCards?: boolean }> = ({ content, showHeroImage = true, showCards = true }) => {
  if (!content) return null;
  const heroImage = showHeroImage ? getCredentialFreeHttpsImageUrl(content.heroImageUrl) : undefined;
  const blocks = showCards ? (content.blocks ?? []).filter((block) => block.active !== false && (block.title.trim() || block.body.trim() || block.imageUrl.trim())) : [];
  if (!heroImage && !content.contentText.trim() && blocks.length === 0) return null;
  return (
    <section aria-label={content.title.trim() ? `${content.title} additional content` : 'Additional page content'} className="kk-managed-page-content mx-auto w-full max-w-7xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
      {heroImage && <figure className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm"><img src={heroImage} alt={content.title.trim() || 'KlickKar page visual'} loading="lazy" decoding="async" className="max-h-[28rem] w-full object-cover" /></figure>}
      <ContentText value={content.contentText} />
      {blocks.length > 0 && <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {blocks.map((block) => {
          const imageUrl = getCredentialFreeHttpsImageUrl(block.imageUrl);
          return <article key={block.id} className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
            {imageUrl && <img src={imageUrl} alt={block.imageAlt.trim() || block.title || 'KlickKar page image'} loading="lazy" decoding="async" className="h-48 w-full object-cover" />}
            <div className="space-y-2 p-5">
              {block.title.trim() && <h2 className="text-base font-bold text-slate-900">{block.title}</h2>}
              {block.body.trim() && <p className="whitespace-pre-wrap text-sm leading-7 text-slate-600">{block.body}</p>}
            </div>
          </article>;
        })}
      </div>}
    </section>
  );
};
