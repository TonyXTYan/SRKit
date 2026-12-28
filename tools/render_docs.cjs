// The native Markdown renderer, with inline and display TeX as static MathML.
// npm exec puts the pinned packages' .bin directory on PATH; use that installation,
// rather than downloading a renderer or font at runtime in the generated page.
const fs = require('node:fs');
const path = require('node:path');
const paths = process.env.PATH.split(path.delimiter)
  .filter(p => path.basename(p) === '.bin')
  .map(p => path.dirname(p));
const { Marked } = require(require.resolve('marked', { paths }));
const temml = require(require.resolve('temml', { paths }));
const marked = new Marked({
  gfm: true,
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
        return '<div class="display-math">' + temml.renderToString(token.text, {
          displayMode: true, throwOnError: true,
        }) + '</div>\n';
      },
    },
    {
      name: 'inlineMath',
      level: 'inline',
      start(src) { return src.indexOf('$'); },
      tokenizer(src) {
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
