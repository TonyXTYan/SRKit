// The Markdown renderer of the documentation, with formulas as static MathML.
// They are written the ways that GitHub shows them right: $...$ in a line, $`...`$ if there is a
// backslash before a sign, and blocks marked math. A block between lines of $$ works here too, but on
// GitHub \\ and \, in it are Markdown escapes.
// npm exec puts the pinned packages' .bin directory on PATH; use that installation,
// rather than downloading a renderer or font at runtime in the generated page.
const fs = require('node:fs');
const path = require('node:path');
const paths = process.env.PATH.split(path.delimiter)
  .filter(p => path.basename(p) === '.bin')
  .map(p => path.dirname(p));
const { Marked } = require(require.resolve('marked', { paths }));
const temml = require(require.resolve('temml', { paths }));
const display = tex => '<div class="maths">' + temml.renderToString(tex, { displayMode: true, throwOnError: true }) + '</div>\n';
const marked = new Marked({
  gfm: true,
  renderer: {
    code(token) { return token.lang === 'math' ? display(token.text) : false; },
  },
  extensions: [
    {
      name: 'displayMath',
      level: 'block',
      start(src) { return src.match(/^\$\$[ \t]*$/m)?.index; },
      tokenizer(src) {
        const m = /^\$\$[ \t]*\r?\n([\s\S]+?)\r?\n\$\$[ \t]*(?:\r?\n|$)/.exec(src);
        if (m) return { type: 'displayMath', raw: m[0], text: m[1] };
      },
      renderer(token) {
        return display(token.text);
      },
    },
    {
      name: 'inlineMath',
      level: 'inline',
      start(src) { return src.indexOf('$'); },
      tokenizer(src) {
        const quoted = /^\$`([^`\n]+)`\$/.exec(src);
        if (quoted) return { type: 'inlineMath', raw: quoted[0], text: quoted[1] };
        const m = /^\$(?!\$|\s)((?:\\[^\n]|[^$\\\n])+?)\$(?!\$|\d)/.exec(src);
        if (m && !/\s$/.test(m[1])) return { type: 'inlineMath', raw: m[0], text: m[1] };
      },
      renderer(token) {
        return temml.renderToString(token.text, { throwOnError: true });
      },
    },
  ],
});
process.stdout.write(marked.parse(fs.readFileSync(0, 'utf8')));
