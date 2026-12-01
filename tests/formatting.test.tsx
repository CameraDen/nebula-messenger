import {it,expect} from 'vitest';
import {renderToStaticMarkup} from 'react-dom/server';
import {FormattedText} from '../src/FormattedText';

it('renders inline styles, nested emphasis and literal code without executing HTML',()=>{
  const html=renderToStaticMarkup(<FormattedText body={'**жирный *курсив*** __линия__ ~~старое~~ `<img onerror=alert(1)>` <script>x</script>'} format="markdown"/>);
  expect(html).toContain('<strong>');expect(html).toContain('<em>');expect(html).toContain('<u>линия</u>');expect(html).toContain('<s>старое</s>');
  expect(html).toContain('<code>&lt;img');expect(html).not.toContain('<img');expect(html).not.toContain('<script>');
});
it('preserves old plain messages and incomplete or very deep markup as harmless text',()=>{
  expect(renderToStaticMarkup(<FormattedText body="**прежний текст**" format="plain"/>)).toBe('**прежний текст**');
  expect(renderToStaticMarkup(<FormattedText body="**незакончено" format="markdown"/>)).toBe('**незакончено');
  const text='**'.repeat(500)+'x'+'**'.repeat(500);
  expect(renderToStaticMarkup(<FormattedText body={text} format="markdown"/>)).toContain('x');
});
