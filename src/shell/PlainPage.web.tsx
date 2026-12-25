import { useSegments } from 'expo-router';

import type { LegalBlock } from '@/features/legal/copy';
import { furtherPages, legalPageAt, legalPages, legalRoutes, updatedLine, type LegalPageId } from '@/features/legal/model';
import { routePattern } from '@/lib/report';

const NEEDED = 'meshfolk needs JavaScript. Turn it on in your browser, then load this page again.';
const OPEN_TO_ALL: readonly LegalPageId[] = ['help', 'privacy', 'terms'];

/**
 * The page for a reader without JavaScript (a browser that has it off, a simple crawler of a
 * store): the whole text of the legal and help pages, and one honest line everywhere else. In a
 * <noscript> of every exported page; with JavaScript on, browser and React leave it alone.
 * Rendered once, in the root layout.
 */
export function PlainPage() {
  const id = legalPageAt(routePattern(useSegments()));
  const page = id ? legalPages[id] : null;
  return (
    <noscript>
      <style>{'.mf-loading { display: none; }'}</style>
      <div className="mf-plain">
        <div>
          <h1>{page ? page.title : 'meshfolk'}</h1>
          {page ? (
            <>
              {updatedLine(page) ? <p>{updatedLine(page)}</p> : null}
              {page.intro.map((block, index) => (
                <PlainBlock key={index} block={block} />
              ))}
              {page.sections.map((section) => (
                <section key={section.heading}>
                  <h2>{section.heading}</h2>
                  {section.blocks.map((block, index) => (
                    <PlainBlock key={index} block={block} />
                  ))}
                </section>
              ))}
            </>
          ) : (
            <p>{NEEDED}</p>
          )}
          <ul>
            {(id ? furtherPages[id] : OPEN_TO_ALL).map((next) => (
              <li key={next}>
                <a href={legalRoutes[next]}>{legalPages[next].title}</a>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </noscript>
  );
}

function PlainBlock({ block }: { block: LegalBlock }) {
  if (typeof block === 'string') return <p>{block}</p>;
  // A button does nothing here; the words around it say what to do.
  if ('action' in block) return null;
  if ('steps' in block) {
    return (
      <ol>
        {block.steps.map((step) => (
          <li key={step}>{step}</li>
        ))}
      </ol>
    );
  }
  return (
    <ul>
      {block.list.map((item) => (
        <li key={item}>{item}</li>
      ))}
    </ul>
  );
}
