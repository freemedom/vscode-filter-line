const MARKS = /\p{Mn}/gu;

export function fold(text: string, caseSensitive: boolean): string {
    if (!text) { return ''; }
    const expanded = expandLigatures(caseSensitive ? text : text.toLowerCase(), caseSensitive);
    return expanded.normalize('NFD').replace(MARKS, '');
}

export function foldPattern(pattern: string, caseSensitive: boolean): string {
    if (!pattern) { return ''; }
    let out = '';
    let inClass = false;
    let classHasMember = false;
    for (let i = 0; i < pattern.length;) {
        const c = pattern[i];
        if (c === '\\') {
            const consumed = consumeEscape(pattern, i, inClass, classHasMember, caseSensitive);
            out += consumed.text;
            classHasMember = consumed.classHasMember;
            i = consumed.next;
            continue;
        }
        if (!inClass) {
            if (c === '[') {
                out += '[';
                inClass = true;
                classHasMember = false;
                i++;
                continue;
            }
            if (isMeta(c)) {
                out += c;
                i++;
                continue;
            }
            out += emitLiteral(fold(c, caseSensitive), false);
            i++;
            continue;
        }
        if (c === ']' && classHasMember) {
            out += ']';
            inClass = false;
            i++;
            continue;
        }
        if (c === '^' && !classHasMember) {
            out += '^';
            i++;
            continue;
        }
        if (c === '-' && classHasMember && i + 1 < pattern.length && pattern[i + 1] !== ']') {
            out += '-';
            i++;
            continue;
        }
        const foldedChar = fold(c, caseSensitive);
        out += emitLiteral(foldedChar, true);
        if (foldedChar.length > 0) { classHasMember = true; }
        i++;
    }
    return out;
}

function expandLigatures(text: string, caseSensitive: boolean): string {
    if (!caseSensitive) {
        return text.replace(/\u0153/g, 'oe').replace(/\u00e6/g, 'ae');
    }
    return text
        .replace(/\u0153/g, 'oe')
        .replace(/\u0152/g, 'OE')
        .replace(/\u00e6/g, 'ae')
        .replace(/\u00c6/g, 'AE');
}

function isMeta(c: string): boolean {
    return '.^$|*+?(){}'.includes(c);
}

function isKeptEscape(c: string): boolean {
    return 'ABDGSWZabdefnrstvwz'.includes(c);
}

function isAsciiLetter(c: string): boolean {
    return (c >= 'A' && c <= 'Z') || (c >= 'a' && c <= 'z');
}

function escapeRegex(text: string): string {
    return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function emitLiteral(folded: string, inClass: boolean): string {
    if (!folded) { return ''; }
    if (inClass) {
        let out = '';
        for (const ch of folded) {
            if (ch === '\\' || ch === ']' || ch === '-' || ch === '^') { out += '\\'; }
            out += ch;
        }
        return out;
    }
    if (folded.length === 1) { return escapeRegex(folded); }
    return `(?:${escapeRegex(folded)})`;
}

function tryParseHex(text: string, start: number, length: number): number | undefined {
    if (start + length > text.length) { return undefined; }
    let value = 0;
    for (let k = 0; k < length; k++) {
        const h = text[start + k];
        let digit: number;
        if (h >= '0' && h <= '9') { digit = h.charCodeAt(0) - 48; }
        else if (h >= 'a' && h <= 'f') { digit = h.charCodeAt(0) - 87; }
        else if (h >= 'A' && h <= 'F') { digit = h.charCodeAt(0) - 55; }
        else { return undefined; }
        value = (value << 4) + digit;
    }
    return value;
}

function consumeProperty(pattern: string, i: number): number {
    const j = i + 2;
    if (j < pattern.length && pattern[j] === '{') {
        const end = pattern.indexOf('}', j + 1);
        return end < 0 ? pattern.length : end + 1;
    }
    return j < pattern.length ? j + 1 : j;
}

function consumeNamedBackref(pattern: string, i: number): number {
    const j = i + 2;
    if (j >= pattern.length) { return j; }
    const open = pattern[j];
    const close = open === '<' ? '>' : open === '\'' ? '\'' : '';
    if (!close) { return j; }
    const end = pattern.indexOf(close, j + 1);
    return end < 0 ? pattern.length : end + 1;
}

function consumeEscape(pattern: string, i: number, inClass: boolean, classHasMember: boolean, caseSensitive: boolean):
    { text: string; next: number; classHasMember: boolean } {
    if (i + 1 >= pattern.length) {
        return { text: '\\', next: i + 1, classHasMember };
    }
    const n = pattern[i + 1];
    const mark = (text: string, next: number, member = true) => ({
        text, next, classHasMember: inClass ? member || classHasMember : classHasMember,
    });
    if (n === 'u') {
        const code = tryParseHex(pattern, i + 2, 4);
        if (code !== undefined) {
            const folded = fold(String.fromCharCode(code), caseSensitive);
            return mark(emitLiteral(folded, inClass), i + 6, folded.length > 0);
        }
    }
    if (n === 'x') {
        const code = tryParseHex(pattern, i + 2, 2);
        if (code !== undefined) {
            const folded = fold(String.fromCharCode(code), caseSensitive);
            return mark(emitLiteral(folded, inClass), i + 4, folded.length > 0);
        }
    }
    if (n === 'p' || n === 'P') {
        const end = consumeProperty(pattern, i);
        return mark(pattern.slice(i, end), end);
    }
    if (n === 'k') {
        const end = consumeNamedBackref(pattern, i);
        return mark(pattern.slice(i, end), end);
    }
    if (n === 'c' && i + 2 < pattern.length) {
        return mark(pattern.slice(i, i + 3), i + 3);
    }
    if (n >= '0' && n <= '9') {
        let j = i + 2;
        while (j < pattern.length && pattern[j] >= '0' && pattern[j] <= '9') { j++; }
        return mark(pattern.slice(i, j), j);
    }
    if (isKeptEscape(n) || isAsciiLetter(n)) {
        return mark(`\\${n}`, i + 2);
    }
    const folded = fold(n, caseSensitive);
    return mark(emitLiteral(folded, inClass), i + 2, folded.length > 0);
}
