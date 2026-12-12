// Formeln im Text: $…$ (im Text) und $$…$$ (eigene Zeile) mit dem lokal abgelegten KaTeX.
// KaTeX baut DOM-Knoten (Stile per CSSOM) – das verträgt sich mit der strengen CSP ohne Inline-Styles.

const VENDOR = new URL('../../vendor/katex/', import.meta.url);
let lib = null;

function katex() {
    if (!lib) {
        const link = document.createElement('link');
        link.rel = 'stylesheet';
        link.href = new URL('katex.min.css', VENDOR).href;
        document.head.append(link);
        lib = import(new URL('katex.mjs', VENDOR).href).then((m) => m.default);
    }
    return lib;
}

// $$…$$ zuerst, dann $…$ ohne Zeilenumbruch; \$ bleibt ein Dollarzeichen
const PATTERN = /\$\$([^$]+?)\$\$|(?<!\\)\$([^$\n]+?)(?<!\\)\$/g;

export function hasMath(text) {
    PATTERN.lastIndex = 0;
    return PATTERN.test(text ?? '');
}

/** Ersetzt Formeln in allen Textknoten von root (die übrigen Knoten bleiben unangetastet). */
export async function renderMath(root, stillWanted = () => true) {
    if (!hasMath(root.textContent)) return;
    const k = await katex();
    if (!stillWanted()) return; // z. B. inzwischen im Bearbeiten-Modus
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const nodes = [];
    while (walker.nextNode()) {
        if (!walker.currentNode.parentElement?.closest('.katex')) nodes.push(walker.currentNode);
    }
    for (const node of nodes) {
        const text = node.nodeValue;
        PATTERN.lastIndex = 0;
        if (!PATTERN.test(text)) continue;
        PATTERN.lastIndex = 0;
        const frag = document.createDocumentFragment();
        let last = 0;
        for (const m of text.matchAll(PATTERN)) {
            frag.append(text.slice(last, m.index));
            const display = m[1] !== undefined;
            const span = document.createElement(display ? 'div' : 'span');
            span.className = display ? 'math-display' : 'math-inline';
            try {
                k.render((display ? m[1] : m[2]).trim(), span, {
                    displayMode: display, throwOnError: false, trust: false, strict: 'ignore', maxSize: 20, maxExpand: 200, output: 'htmlAndMathml',
                });
            } catch {
                span.textContent = m[0];
            }
            frag.append(span);
            last = m.index + m[0].length;
        }
        frag.append(text.slice(last).replace(/\\\$/g, '$'));
        node.replaceWith(frag);
    }
}
