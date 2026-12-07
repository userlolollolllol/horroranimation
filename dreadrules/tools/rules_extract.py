#!/usr/bin/env python3
"""Pull the numbered rules out of a rules-horror-writer script.

    python tools/rules_extract.py script.md                 -> rules.txt (one rule per line, in number order)
    python tools/rules_extract.py part1.md part2.md -o rules.txt
    python tools/rules_extract.py script.md --media         -> also prints  N <TAB> medium <TAB> text

Reads the canonical rule lines the writer skill prints:   > **7.** Rule text.
and the optional caption line above them:                 > *[JUMBOTRON, white letters on red]*
A rule printed again with the same number (a revised or counterfeit rule) replaces the earlier
wording, so the list always has one line per rule slot. Feeds `tools/dreadrules.mjs --rules rules.txt`
and gives the animation skill the medium of every rule (see references/RULES-TO-VIDEO.md).
Standard library only.
"""
import argparse, re, sys
from pathlib import Path

RULE = re.compile(r'^\s*>\s*\*\*\s*(\d+)\s*\.\s*\*\*\s*(.+?)\s*$')
CAPTION = re.compile(r'^\s*>\s*\*\[\s*(.+?)\s*\]\*\s*$')


def clean(t):
    return re.sub(r'\s+', ' ', t.replace('**', '').replace('*', '')).strip()


def extract(paths):
    rules, media = {}, {}
    for p in paths:
        pending = ''
        for line in Path(p).read_text(encoding='utf-8').splitlines():
            m = CAPTION.match(line)
            if m:
                pending = m.group(1)
                continue
            m = RULE.match(line)
            if m:
                n = int(m.group(1))
                rules[n] = clean(m.group(2))
                if pending:
                    media[n] = pending
                pending = ''
            elif line.strip() and not line.lstrip().startswith('>'):
                pending = ''
    return rules, media


def main():
    ap = argparse.ArgumentParser(description=__doc__.split('\n')[0])
    ap.add_argument('files', nargs='+')
    ap.add_argument('-o', '--out', default='rules.txt')
    ap.add_argument('--media', action='store_true', help='also print number, medium and text')
    a = ap.parse_args()
    rules, media = extract(a.files)
    if not rules:
        sys.exit('no "> **N.** rule" lines found: is this a rules-horror-writer script?')
    nums = sorted(rules)
    Path(a.out).write_text('\n'.join(rules[n] for n in nums) + '\n', encoding='utf-8')
    gaps = [n for n in range(1, nums[-1] + 1) if n not in rules]
    print(f'{len(nums)} rules -> {a.out}' + (f'  (missing numbers: {gaps})' if gaps else ''))
    if a.media:
        for n in nums:
            print(f'{n}\t{media.get(n, "")}\t{rules[n]}')


if __name__ == '__main__':
    main()
