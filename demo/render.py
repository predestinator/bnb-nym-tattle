# Builds the demo video from terminal logs, test output and report screenshots.
import subprocess, os, textwrap
from PIL import Image, ImageDraw, ImageFont

W, H = 1280, 720
MONO = '/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf'
SANS = '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf'
BOLD = '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'
f_mono = ImageFont.truetype(MONO, 19)
f_title = ImageFont.truetype(BOLD, 44)
f_sub = ImageFont.truetype(SANS, 26)
f_cap = ImageFont.truetype(SANS, 24)
os.makedirs('demo/frames', exist_ok=True)

def base(caption):
    im = Image.new('RGB', (W, H), '#141416')
    d = ImageDraw.Draw(im)
    d.rectangle((0, H - 70, W, H), fill='#232326')
    lines = textwrap.wrap(caption, 95)[:2]
    for i, l in enumerate(lines):
        d.text((30, H - 62 + i * 30), l, fill='#f0efe9', font=f_cap)
    return im, d

def title(path, head, sub, caption):
    im, d = base(caption)
    d.text((W // 2, 270), head, fill='#e8c547', font=f_title, anchor='mm')
    for i, l in enumerate(textwrap.wrap(sub, 70)):
        d.text((W // 2, 340 + i * 36), l, fill='#f0efe9', font=f_sub, anchor='mm')
    im.save(path)

def terminal(path, text, caption, head):
    im, d = base(caption)
    d.text((30, 18), head, fill='#e8c547', font=f_sub)
    y = 64
    for line in text.splitlines():
        for l in textwrap.wrap(line, 105) or ['']:
            color = '#f0efe9'
            if 'blocked' in l or 'failed' in l or 'stopped' in l or 'rejected' in l: color = '#f08a75'
            if l.startswith('$'): color = '#8fd18f'
            d.text((30, y), l, fill=color, font=f_mono)
            y += 25
            if y > H - 90: break
    im.save(path)

def shot(path, png, caption, top=0, zoom=1.0):
    im, d = base(caption)
    s = Image.open(png).convert('RGB')
    # top is in source pixels; the crop is scaled to the frame width.
    s = s.crop((0, top, s.width, min(s.height, top + int((H - 70) / zoom))))
    w = int(s.width * zoom)
    s = s.resize((w, int(s.height * zoom)))
    if w > W:
        s = s.crop(((w - W) // 2, 0, (w + W) // 2, s.height))
        w = W
    im.paste(s, ((W - w) // 2, 0))
    im.save(path)

def read(p):
    return open(p).read()

scenes = []
def add(name, secs, fn):
    p = f'demo/frames/{len(scenes):02d}-{name}.png'
    fn(p)
    scenes.append((p, secs))

tests = subprocess.run(['node', '--test', 'test/*.test.mjs'], shell=True, capture_output=True, text=True).stdout
tests = '\n'.join(l for l in tests.splitlines() if l.startswith('✔') or l.startswith('ℹ'))
report_md = read('report/routing-report.md')

def section(md, start, end=None):
    a = md.index(start)
    b = md.index(end) if end else len(md)
    return md[a:b].strip()

add('title', 10, lambda p: title(p, 'Tattle', 'A BNB Chain testnet agent whose product is its own Nym routing report', 'BNB Privacy Hackathon, Nym track. Watch an address, read a price, send a testnet payment, and show where every packet went.'))
add('idea', 14, lambda p: title(p, 'Every request goes through mixFetch', 'A tripwire wraps the process and blocks any socket that is not headed for the Nym tunnel.', 'Requests go through @nymproject/mix-fetch. There is no clearnet fallback: if the tunnel is down, the call fails.'))
add('watch', 15, lambda p: terminal(p, '$ node src/cli.mjs watch\n' + read('demo/watch-run.log'), 'The watch command. The tunnel setup reaches a Nym entry gateway, and the gateway closes the connection.', 'Watch an address'))
add('bypass', 16, lambda p: terminal(p, '$ node src/cli.mjs bypass\n' + read('demo/bypass-run.log'), 'Two deliberate bypasses, a native fetch to the RPC and a raw socket to the price API, are both refused by the tripwire.', 'Bypass check'))
add('tests', 12, lambda p: terminal(p, '$ npm test\n' + tests, 'Thirteen tests cover the tripwire, the light-floor maths, the report output and the payment path.', 'Tests'))
add('run', 14, lambda p: terminal(p, '$ node src/cli.mjs report --runs 5\n' + read('demo/report-run.log'), 'The report run writes report.json, routing-report.md and index.html.', 'Routing report run'))
add('flows', 20, lambda p: shot(p, 'demo/screens/report-page-full.png', 'Part 1: each outbound flow marked mixnet or clearnet, with a reason for every clearnet flow.', 340, 1.16))
add('echo', 17, lambda p: shot(p, 'demo/screens/report-page-full.png', 'Parts 2 and 3: the echo IP check and the bypass check. The mixnet IP is missing because the tunnel never came up.', 1675, 1.16))
add('latency', 20, lambda p: shot(p, 'demo/screens/report-page-full.png', 'Part 4: direct latency for three flows next to the light floor from Goa. The direct times are below the floor, which points at the egress proxy.', 2480, 0.86))
add('honest', 18, lambda p: title(p, 'What could not run here', 'The build machine drops TLS on ports other than 443. Nym gateways listen for wss on port 9001, so no request went through the mixnet.', 'The agent failed closed instead of leaking to clearnet. Mixnet IP and mixnet latency need a network that allows port 9001.'))
add('end', 5, lambda p: title(p, 'Tattle', 'github.com/predestinator/bnb-nym-tattle (private)', 'Code, tests, routing report and submission draft are in the private repo.'))

with open('demo/frames/list.txt', 'w') as f:
    for p, s in scenes:
        f.write(f"file '{os.path.basename(p)}'\nduration {s}\n")
    f.write(f"file '{os.path.basename(scenes[-1][0])}'\n")
print(sum(s for _, s in scenes), 'seconds planned')
