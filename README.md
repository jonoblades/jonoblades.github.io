# bladeski.github.io-eleventy

## CMS previews

The Sveltia previews for Writing, Fifty Word Stories and Writing Index use the
site stylesheet and build `/admin/preview-chrome.html` from the shared Liquid
includes. Run `yarn build` after changing those includes. Previews do not run
site scripts or analytics, so interactive site features are not initialized and
the JavaScript-generated table of contents is absent.

The index preview reads the Writing collection from the CMS when a section has
Show Writing enabled. It shows saved collection entries, not unsaved edits in
another editor; loading errors are displayed in the preview. Quotes and saved
collection bodies use the CMS-bundled Markdown parser with soft line breaks
disabled and sanitized HTML. Unlike the CMS rich-text renderer, they do not
resolve uploaded image paths or custom editor components, and their Markdown
and raw HTML handling can still differ from Eleventy's. Live rich-text widgets
use the CMS renderer, whose single-line-break behavior differs from Eleventy.
Post reading time is calculated from sanitized preview Markdown and may differ
from the published count. Metadata not shown by the published layouts is not
previewed.

The Home Page and Résumé entries edit YAML data files and use section blocks
with rich-text content. Résumé blocks also support skill groups, dated entries
and content visibility in CV mode.
