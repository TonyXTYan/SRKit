# The typeface of numbers and formulas

`physics-kits-math.woff2` is a part of [Latin Modern Math](https://www.gust.org.pl/projects/e-foundry/lm-math) 1.959 by B. Jackowski, P. Strzelczyk and P. Pianowski, on behalf of TeX Users
Groups. It is the typeface that LaTeX sets its formulas in, after D. E. Knuth's Computer Modern. The GUST Font License, in `GUST-FONT-LICENSE.txt`, holds for it and asks that a changed font
has a name of its own, so this one is called Physics Kits Math.

Three things are changed. It has only the signs that `demos/kit/tex.js` can ask for, which makes it a twentieth of the size, and its lines are as high as those of other typefaces, where the
original's are five times as high. An index hangs less far below a letter that goes below the line itself, such as φ, as browsers don't make the difference
that LaTeX makes there. `tools/font.py` makes it again from the original:

```bash
python3 -m pip install fonttools brotli
python3 tools/font.py latinmodern-math.otf
```
