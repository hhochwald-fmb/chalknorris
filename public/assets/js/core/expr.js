// Sicherer Parser für Funktionsterme wie „2x^2 + 2“, „sin(x)“, „0,5·x“ – ohne eval (CSP).
// Erlaubt: Zahlen (Komma oder Punkt), x, pi/π, e, + − * / · : ^ ², ³, Klammern,
// implizite Multiplikation (2x, 2(x+1), x sin(x)) und die Funktionen unten.

const FUNCS = {
    sin: Math.sin, cos: Math.cos, tan: Math.tan, asin: Math.asin, acos: Math.acos, atan: Math.atan,
    sqrt: Math.sqrt, wurzel: Math.sqrt, abs: Math.abs, betrag: Math.abs, ln: Math.log, log: Math.log10, lg: Math.log10,
    exp: Math.exp, sinh: Math.sinh, cosh: Math.cosh, tanh: Math.tanh,
};
const CONSTS = { pi: Math.PI, 'π': Math.PI, e: Math.E };

function tokenize(src) {
    const s = src.replace(/\s+/g, '').replace(/[·×*]/g, '*').replace(/[:÷]/g, '/').replace(/[−–]/g, '-')
        .replace(/²/g, '^2').replace(/³/g, '^3').replace(/√/g, 'sqrt');
    const out = [];
    let i = 0;
    while (i < s.length) {
        const ch = s[i];
        if (/[0-9.,]/.test(ch)) {
            let j = i;
            while (j < s.length && /[0-9.,]/.test(s[j])) j++;
            const num = Number(s.slice(i, j).replace(',', '.'));
            if (Number.isNaN(num)) throw new Error(`Zahl „${s.slice(i, j)}“ verstehe ich nicht.`);
            out.push({ t: 'num', v: num });
            i = j;
        } else if (/[a-zπ]/i.test(ch)) {
            let j = i;
            while (j < s.length && /[a-zπ]/i.test(s[j])) j++;
            let word = s.slice(i, j).toLowerCase();
            // Wörter zerlegen: „xsin“ → x, sin; „2pix“ → pi, x
            while (word) {
                const f = Object.keys(FUNCS).sort((a, b) => b.length - a.length).find((k) => word.startsWith(k));
                const c = Object.keys(CONSTS).sort((a, b) => b.length - a.length).find((k) => word.startsWith(k));
                if (f && (!c || f.length >= c.length)) { out.push({ t: 'fn', v: f }); word = word.slice(f.length); }
                else if (c) { out.push({ t: 'num', v: CONSTS[c] }); word = word.slice(c.length); }
                else if (word[0] === 'x') { out.push({ t: 'x' }); word = word.slice(1); }
                else throw new Error(`„${word}“ kenne ich nicht. Erlaubt sind x, Zahlen und Funktionen wie sin, sqrt, ln.`);
            }
            i = j;
        } else if ('+-*/^()'.includes(ch)) {
            out.push({ t: 'op', v: ch });
            i++;
        } else {
            throw new Error(`Zeichen „${ch}“ ist nicht erlaubt.`);
        }
    }
    // Implizite Multiplikation einfügen
    const res = [];
    for (const tok of out) {
        const prev = res[res.length - 1];
        const prevEnds = prev && (prev.t === 'num' || prev.t === 'x' || (prev.t === 'op' && prev.v === ')'));
        const curStarts = tok.t === 'num' || tok.t === 'x' || tok.t === 'fn' || (tok.t === 'op' && tok.v === '(');
        if (prevEnds && curStarts) res.push({ t: 'op', v: '*' });
        res.push(tok);
    }
    return res;
}

/**
 * Übersetzt einen Term in eine Funktion f(x). Wirft Error mit verständlicher Meldung.
 * Grammatik: sum := prod (('+'|'-') prod)* ; prod := unary (('*'|'/') unary)* ;
 * unary := '-' unary | pow ; pow := atom ('^' unary)? ; atom := num | x | fn atom | '(' sum ')'
 */
export function compile(src) {
    let text = String(src ?? '').trim();
    if (!text) throw new Error('Bitte einen Term eingeben.');
    if (text.length > 200) throw new Error('Der Term ist zu lang.');
    text = text.replace(/^(y|f\(x\))\s*=/i, '');
    const toks = tokenize(text);
    let p = 0;
    const peek = () => toks[p];
    const isOp = (v) => peek()?.t === 'op' && peek().v === v;

    function sum() {
        let node = prod();
        while (isOp('+') || isOp('-')) {
            const op = toks[p++].v;
            const a = node;
            const b = prod();
            node = op === '+' ? (x) => a(x) + b(x) : (x) => a(x) - b(x);
        }
        return node;
    }
    function prod() {
        let node = unary();
        while (isOp('*') || isOp('/')) {
            const op = toks[p++].v;
            const a = node;
            const b = unary();
            node = op === '*' ? (x) => a(x) * b(x) : (x) => a(x) / b(x);
        }
        return node;
    }
    function unary() {
        if (isOp('-')) { p++; const a = unary(); return (x) => -a(x); }
        if (isOp('+')) { p++; return unary(); }
        return pow();
    }
    function pow() {
        const base = atom();
        if (isOp('^')) {
            p++;
            const ex = unary(); // rechtsassoziativ: 2^3^2 = 2^(3^2)
            return (x) => base(x) ** ex(x);
        }
        return base;
    }
    function atom() {
        const tok = toks[p++];
        if (!tok) throw new Error('Der Term ist unvollständig.');
        if (tok.t === 'num') { const v = tok.v; return () => v; }
        if (tok.t === 'x') return (x) => x;
        if (tok.t === 'fn') {
            const f = FUNCS[tok.v];
            const arg = isOp('(') ? atom() : pow();
            return (x) => f(arg(x));
        }
        if (tok.t === 'op' && tok.v === '(') {
            const inner = sum();
            if (!isOp(')')) throw new Error('Eine Klammer wird nicht geschlossen.');
            p++;
            return inner;
        }
        throw new Error(`Unerwartetes „${tok.v}“.`);
    }

    const fn = sum();
    if (p < toks.length) throw new Error(toks[p].v === ')' ? 'Eine Klammer zu viel.' : `Unerwartetes „${toks[p].v ?? toks[p].t}“.`);
    return fn;
}
