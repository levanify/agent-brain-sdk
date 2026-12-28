"""
Files as people really send them: old formats, odd encodings, archives in archives, broken ones, very large ones.
Each fact has a word of its own, ZEBRA01 to ZEBRA35, so run.ts can look whether it is found.

    python3 -m venv v && v/bin/pip install python-docx openpyxl python-pptx pillow
    v/bin/python evals/messy/make.py evals/data/messy        needs LibreOffice (soffice) too
"""
import base64
import io
import os
import subprocess
import sys
import tempfile
import zipfile
from email.message import EmailMessage

import docx
import openpyxl
import pptx
from PIL import Image, ImageDraw, ImageFont

D = sys.argv[1]
os.makedirs(D, exist_ok=True)
CONV = tempfile.mkdtemp()
w = lambda n, b: open(os.path.join(D, n), 'wb').write(b if isinstance(b, bytes) else b.encode())


def rd(n):
    return open(os.path.join(D, n), 'rb').read()


# documents
d = docx.Document()
d.add_heading('Yard rules', 1)
d.add_paragraph('The yard code is ZEBRA01.')
t = d.add_table(2, 2)
t.cell(0, 0).text = 'Gate'
t.cell(0, 1).text = 'Code'
t.cell(1, 0).text = 'North'
t.cell(1, 1).text = 'ZEBRA02'
d.sections[0].header.paragraphs[0].text = 'Header ZEBRA03'
d.save(D + '/yard.docx')
b = openpyxl.Workbook()
s = b.active
s.title = 'Cranes'
s.append(['Fleet of 2026', None, None])
s.merge_cells('A1:C1')
s.append(['Crane', 'Owner', 'Price'])
s.append(['ZEBRA04', 'Kestrel', 40000])
s.append(['K2', '=1+1', 0.153])
s['C4'].number_format = '0.0%'
s2 = b.create_sheet('Old')
s2.sheet_state = 'hidden'
s2.append(['Crane', 'Reason'])
s2.append(['ZEBRA05', 'broken'])
b.save(D + '/fleet.xlsx')
p = pptx.Presentation()
sl = p.slides.add_slide(p.slide_layouts[1])
sl.shapes.title.text = 'Plan ZEBRA06'
sl.placeholders[1].text = 'Start in May'
sl.notes_slide.notes_text_frame.text = 'Say that ZEBRA07 is late'
p.save(D + '/plan.pptx')
for src, ext in [('yard.docx', 'doc'), ('yard.docx', 'odt'), ('yard.docx', 'rtf'), ('yard.docx', 'pdf'), ('fleet.xlsx', 'xls'), ('fleet.xlsx', 'ods'), ('plan.pptx', 'ppt'), ('plan.pptx', 'odp')]:
    subprocess.run(['soffice', '--headless', '--convert-to', ext, '--outdir', CONV, D + '/' + src], capture_output=True)
    base = src.split('.')[0]
    os.replace(f'{CONV}/{base}.{ext}', f'{D}/old-{base}.{ext}')
# pictures
font = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf', 40)


def pic(text, size=(1100, 500)):
    i = Image.new('RGB', size, 'white')
    ImageDraw.Draw(i).multiline_text((40, 60), text, fill='black', font=font, spacing=20)
    return i


def enc(i, fmt, **k):
    o = io.BytesIO()
    i.save(o, fmt, **k)
    return o.getvalue()


w('photo.jpg', enc(pic('Meter reading\nZEBRA08 is 4415 hours'), 'JPEG', quality=60))
w('scan.tiff', enc(pic('Delivery note\nZEBRA09 arrived'), 'TIFF'))
w('shot.webp', enc(pic('Error log\nZEBRA10 failed'), 'WEBP'))
w('turned.png', enc(pic('Turned page\nZEBRA11 on its side').rotate(90, expand=True), 'PNG'))
# text in other codings
w('gb.txt', '起重机编号 ZEBRA12 在仓库'.encode('gb18030'))
w('utf16.csv', 'Crane;Site\nZEBRA13;Tuas\n'.encode('utf-16'))
w('latin.txt', 'Der Kran heißt ZEBRA14 in München'.encode('cp1252'))
w('page.html', '<html><head><style>p{}</style><script>var x="no"</script></head><body><h1>Site</h1><p>ZEBRA15 &amp; co</p></body></html>')
w('data.json', '{"crane":{"id":"ZEBRA16","ok":true}}')
w('meet.ics', 'BEGIN:VCALENDAR\r\nBEGIN:VEVENT\r\nSUMMARY:Lift test ZEBRA17\r\nDTSTART:20260505T090000Z\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n')
w('card.vcf', 'BEGIN:VCARD\nVERSION:3.0\nFN:Dana Ong\nNOTE:ZEBRA18\nEMAIL:dana@kestrel.example\nEND:VCARD\n')
w('README', 'No ending, ZEBRA19 inside')
w('server.log', '2026-01-01 ZEBRA20 started\n' * 50)
w('wrong-name.txt', rd('yard.docx').replace(b'x', b'x'))


# mails
def mail(sub, **h):
    m = EmailMessage()
    m['From'] = 'Pat Lim <pat@kestrel.example>'
    m['To'] = 'mei@acme.example'
    m['Subject'] = sub
    m['Message-ID'] = f'<{sub.replace(" ","")}@k>'
    m['Date'] = 'Mon, 02 Nov 2026 09:12:00 +0800'
    return m


m = mail('Only html')
m.set_content('<p>Hello</p><table><tr><th>Part</th><th>Qty</th></tr><tr><td>ZEBRA21</td><td>4</td></tr></table>', subtype='html')
w('html.eml', m.as_bytes())
w(
    'gb.eml',
    b'From: =?gb2312?B?'
    + base64.b64encode('陈伟'.encode('gb2312'))
    + b'?= <chen@o.example>\r\nSubject: =?gb2312?B?'
    + base64.b64encode('起重机'.encode('gb2312'))
    + b'?=\r\nMessage-ID: <gb@o>\r\nContent-Type: text/plain; charset=gb2312\r\nContent-Transfer-Encoding: 8bit\r\n\r\n'
    + '编号 ZEBRA22 到了'.encode('gb2312'),
)
w('raw.eml', b'from: pat@kestrel.example\nsubject: no type\n\nZEBRA23 in a bare mail\n')
w('nodate.eml', b'Subject: x\r\nDate: yesterday-ish\r\nMIME-Version: 1.0\r\nContent-Type: multipart/mixed; boundary="q"\r\n\r\n--q\r\nContent-Type: text/plain\r\n\r\nZEBRA24 and no end')
z = io.BytesIO()
zf = zipfile.ZipFile(z, 'w', zipfile.ZIP_DEFLATED)
zf.writestr('a/b/notes.txt', 'ZEBRA25 deep in a folder')
zf.writestr('__MACOSX/._x', 'junk')
inner = io.BytesIO()
zi = zipfile.ZipFile(inner, 'w')
zi.writestr('fleet.xlsx', rd('fleet.xlsx').replace(b'', b''))
zi.writestr('in.csv', 'Crane,Hours\nZEBRA26,12\n')
zi.close()
zf.writestr('more.zip', inner.getvalue())
zf.close()
w('bundle.zip', z.getvalue())
fw = mail('Inner')
fw.set_content('ZEBRA27 said in the forwarded one')
fw.add_attachment('Crane,Hours\nZEBRA28,9\n', subtype='csv', filename='hours.csv')
m = mail('Outer')
m.set_content('See below and attached.')
m.add_attachment(fw)
m.add_attachment(rd('bundle.zip'), maintype='application', subtype='zip', filename='bundle.zip')
m.add_attachment(rd('photo.jpg'), maintype='application', subtype='octet-stream', filename='IMG_1.JPG')
w('outer.eml', m.as_bytes())
m = mail('Picture only')
m.set_content('<img src="cid:a">', subtype='html')
m.add_related(enc(pic('Notice\nZEBRA29 is closed'), 'PNG'), 'image', 'png', cid='<a>')
w('picture.eml', m.as_bytes())
m = mail('Logo')
m.set_content('ZEBRA30 with a logo')
m.add_attachment(enc(Image.new('RGB', (60, 20), 'red'), 'PNG'), maintype='image', subtype='png', filename='logo.png', disposition='inline')
w('logo.eml', m.as_bytes())
w(
    'two.mbox',
    b'From a@b Mon Jan  1 00:00:00 2026\nFrom: a@b.example\nSubject: One\nMessage-ID: <m1@b>\n\nZEBRA31 one\n\nFrom a@b Mon Jan  1 00:00:01 2026\nFrom: a@b.example\nSubject: Two\nMessage-ID: <m2@b>\n\nZEBRA32 two\n',
)
# big
w('big.csv', 'Crane,Site,Hours\n' + ''.join(f'C{i},Site {i%50},{i*3}\n' for i in range(400000)) + 'ZEBRA33,Tuas,77\n')
w('big.txt', 'All work and no play makes the crane rust. ' * 250000 + 'ZEBRA34 at the end.')
b = openpyxl.Workbook(write_only=True)
s = b.create_sheet('Big')
s.append(['Crane', 'Site', 'Hours'])
[s.append([f'C{i}', f'Site {i%50}', i]) for i in range(60000)]
s.append(['ZEBRA35', 'Tuas', 77])
b.save(D + '/big.xlsx')
# unreadable
w('empty.txt', b'')
w('empty.pdf', b'')
w('song.mp3', b'ID3\x03\x00' + os.urandom(4000))
w('tool.exe', b'MZ\x90\x00' + os.urandom(5000))
w('cut.pdf', rd('old-yard.pdf')[:3000])
w('cut.docx', rd('yard.docx')[:4000])
w('cut.zip', rd('bundle.zip')[:200])
w('noise.png', b'\x89PNG\r\n\x1a\n' + os.urandom(3000))
z = io.BytesIO()
zf = zipfile.ZipFile(z, 'w', zipfile.ZIP_DEFLATED)
zf.writestr('zeros.txt', b'0' * 700_000_000)
zf.close()
w('bomb.zip', z.getvalue())
print(len(os.listdir(D)))
