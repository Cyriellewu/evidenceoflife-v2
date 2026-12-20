import { describe, expect, it } from 'vitest';
import { autocorrectTitle, editDistance, vocabularyCanonicals } from '@/lib/titleAutocorrect';

describe('autocorrectTitle', () => {
  it('fixes a stuttered brand glued to Chinese (the reported "回复linkedinin")', () => {
    expect(autocorrectTitle('回复linkedinin', [])).toBe('回复LinkedIn');
  });

  it('applies canonical casing on an exact match', () => {
    expect(autocorrectTitle('看amazon面试', [])).toBe('看Amazon面试');
    expect(autocorrectTitle('doordash nda', [])).toBe('DoorDash nda');
    expect(autocorrectTitle('push to github', [])).toBe('push to GitHub');
  });

  it('fixes doubled words and one-letter slips', () => {
    expect(autocorrectTitle('googlegoogle 搜一下', [])).toBe('Google 搜一下');
    expect(autocorrectTitle('amazonon 退货', [])).toBe('Amazon 退货');
    expect(autocorrectTitle('reply on linkdin', [])).toBe('reply on LinkedIn');
    expect(autocorrectTitle('starbuks coffee', [])).toBe('Starbucks coffee');
  });

  it('the person\'s own spelling wins', () => {
    expect(autocorrectTitle('nysc 96街', ['NYSC 健身'])).toBe('NYSC 96街');
    expect(autocorrectTitle('doordash 面试', ['Doordash 面试'])).toBe('Doordash 面试');
    expect(autocorrectTitle('call raffaela', ['给Raffaela打电话'])).toBe('call Raffaela');
  });

  it('leaves short words, acronyms, digits, plain English, URLs, emails and Chinese alone', () => {
    for (const s of [
      'api', 'AWS', 'abc123', 'hello world', 'LINKEDIN', '买菜做饭', '回复邮件',
      'see https://linkedin.com/in/someone', 'mail me@amazon.com', 'www.github.com',
      'apple pie', 'zoom in', 'slack off', 'read the clause', 'linked list', 'node-github',
    ]) {
      expect(autocorrectTitle(s, [])).toBe(s);
    }
  });

  it('leaves an ambiguous near-match unchanged', () => {
    // "brandx" is one edit from both of the person's spellings.
    expect(autocorrectTitle('brandx', ['BrandA', 'BrandB'])).toBe('brandx');
  });

  it('does not learn sentence-start capitals from English titles', () => {
    expect(vocabularyCanonicals(['Call mom', 'Pick up Costco order', 'NYSC 健身'])).toEqual(['Costco', 'NYSC']);
    expect(autocorrectTitle('call mom', ['Call mom'])).toBe('call mom');
  });

  it('editDistance counts an adjacent swap as one edit', () => {
    expect(editDistance('gogole', 'google')).toBe(1);
    expect(editDistance('linkedinin', 'linkedin')).toBe(2);
  });
});
