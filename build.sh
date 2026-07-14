#!/bin/sh
# Bundle index.html + styles.css + src/*.js into one self-contained file
# at dist/oscillon.html — drop it anywhere (e.g. your website) as-is.
cd "$(dirname "$0")"
mkdir -p dist
python3 - <<'EOF'
html = open('index.html').read()
css = open('styles.css').read()
engine = open('src/engine.js').read()
ui = open('src/ui.js').read()
html = html.replace('<link rel="stylesheet" href="styles.css" />',
                    '<style>\n' + css + '\n</style>')
html = html.replace('<script src="src/engine.js"></script>',
                    '<script>\n' + engine + '\n</script>')
html = html.replace('<script src="src/ui.js"></script>',
                    '<script>\n' + ui + '\n</script>')
open('dist/oscillon.html', 'w').write(html)
print('dist/oscillon.html  %.1f KB' % (len(html) / 1024))
EOF
