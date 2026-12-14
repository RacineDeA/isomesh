#!/usr/bin/env python3
"""Fabrique exemples/schema-visio-fictif.vsdx : un dessin Visio fictif, construit comme ceux qu'enregistre Visio
(archive OPC, gabarits réseau groupés avec leurs données de forme, connecteurs dynamiques collés, conteneur,
groupe fait à la main, ligne non collée, page d'arrière-plan). Sert d'exemple et aux tests de l'import Visio.

    python3 tests/visio/fabriquer-vsdx-fictif.py
"""
import os, zipfile
from xml.sax.saxutils import escape, quoteattr

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
OUT = os.path.join(ROOT, 'exemples', 'schema-visio-fictif.vsdx')
NS = "xmlns='http://schemas.microsoft.com/office/visio/2012/main' xmlns:r='http://schemas.openxmlformats.org/officeDocument/2006/relationships' xml:space='preserve'"
HEAD = "<?xml version='1.0' encoding='utf-8' ?>\n"
REL_NS = 'http://schemas.microsoft.com/visio/2010/relationships/'

def cell(n, v, f=None):
    return f"<Cell N='{n}' V={quoteattr(str(v))}" + (f" F={quoteattr(f)}" if f else '') + '/>'

def rect_geom():
    return ("<Section N='Geometry' IX='0'><Row T='RelMoveTo' IX='1'><Cell N='X' V='0'/><Cell N='Y' V='0'/></Row>"
            "<Row T='RelLineTo' IX='2'><Cell N='X' V='1'/><Cell N='Y' V='0'/></Row><Row T='RelLineTo' IX='3'><Cell N='X' V='1'/><Cell N='Y' V='1'/></Row>"
            "<Row T='RelLineTo' IX='4'><Cell N='X' V='0'/><Cell N='Y' V='1'/></Row><Row T='RelLineTo' IX='5'><Cell N='X' V='0'/><Cell N='Y' V='0'/></Row></Section>")

NET_PROPS = [('AssetNumber', 'Asset Number'), ('SerialNumber', 'Serial Number'), ('Manufacturer', 'Manufacturer'), ('ProductNumber', 'Product Number'),
             ('NetworkName', 'Network Name'), ('IPAddress', 'IP Address'), ('MACAddress', 'MAC Address'), ('OperatingSystem', 'Operating System'), ('Location', 'Location')]

def props(values, defaults=False):
    rows = ''
    for key, label in NET_PROPS:
        if defaults or key in values:
            rows += f"<Row N='{key}'>{cell('Value', values.get(key, ''))}<Cell N='Label' V={quoteattr(label)}/>{cell('Type', 0)}</Row>"
    return f"<Section N='Property'>{rows}</Section>" if rows else ''

# gabarits, comme dans les gabarits « Réseau » de Visio : forme de tête groupée (ID 5) avec une sous-forme (ID 6)
MASTERS = [  # (ID, NameU, Name affiché, type)
    (2, 'Dynamic connector', 'Connecteur dynamique', 'connector'), (3, 'Cloud', 'Nuage', 'net'), (4, 'Firewall', 'Pare-feu', 'net'),
    (5, 'Switch', 'Commutateur', 'net'), (6, 'Server', 'Serveur', 'net'), (7, 'Database server', 'Serveur de base de données', 'net'),
    (8, 'PC', 'PC', 'net'), (9, 'Laptop computer', 'Ordinateur portable', 'net'), (10, 'Wireless access point', "Point d'accès sans fil", 'net'),
    (11, 'Printer', 'Imprimante', 'net'), (12, 'Router', 'Routeur', 'net'), (13, 'Comm-link', 'Liaison de communication', 'connector'),
    (14, 'Container 1', 'Conteneur 1', 'container'),
]

def master_xml(kind):
    if kind == 'connector':
        sh = (f"<Shape ID='5' Type='Shape' LineStyle='3' FillStyle='3' TextStyle='3'>{cell('PinX', 1.18)}{cell('PinY', 1.18)}{cell('Width', 1.18)}{cell('Height', -1.18)}"
              f"{cell('BeginX', .59)}{cell('BeginY', 1.77)}{cell('EndX', 1.77)}{cell('EndY', .59)}{cell('ObjType', 2)}{cell('BeginArrow', 0)}{cell('EndArrow', 0)}{cell('LinePattern', 1)}</Shape>")
    elif kind == 'container':
        sh = (f"<Shape ID='5' Type='Shape' LineStyle='3' FillStyle='3' TextStyle='3'>{cell('PinX', 2)}{cell('PinY', 1.5)}{cell('Width', 4)}{cell('Height', 3)}{cell('LocPinX', 2)}{cell('LocPinY', 1.5)}"
              f"{cell('FillForegnd', '#ffffff')}<Section N='User'><Row N='msvStructureType'>{cell('Value', 'Container', '\"Container\"')}</Row></Section>{rect_geom()}</Shape>")
    else:
        sh = (f"<Shape ID='5' Type='Group' LineStyle='3' FillStyle='3' TextStyle='3'>{cell('PinX', .5)}{cell('PinY', .5)}{cell('Width', .75)}{cell('Height', .75)}"
              f"{cell('LocPinX', .375)}{cell('LocPinY', .375)}{props({}, True)}<Shapes><Shape ID='6' Type='Shape'>{cell('PinX', .375)}{cell('PinY', .375)}"
              f"{cell('Width', .75)}{cell('Height', .75)}{rect_geom()}</Shape></Shapes></Shape>")
    return f"{HEAD}<MasterContents {NS}><Shapes>{sh}</Shapes></MasterContents>"

class Page:
    def __init__(self):
        self.shapes, self.connects, self.next = [], [], 1

    def nid(self):
        self.next += 1
        return self.next - 1

    def dev(self, master, x, y, text=None, w=.75, h=.75, **pv):
        i = self.nid()
        sub = f"<Shapes><Shape ID='{self.nid()}' MasterShape='6'/></Shapes>"
        t = f"<Text>{escape(text)}</Text>" if text else ''
        self.shapes.append(f"<Shape ID='{i}' NameU='{escape(dict((m[0], m[1]) for m in MASTERS)[master])}.{i}' Type='Group' Master='{master}'>{cell('PinX', x)}{cell('PinY', y)}"
                           f"{cell('Width', w)}{cell('Height', h)}{cell('LocPinX', w / 2)}{cell('LocPinY', h / 2)}{props(pv)}{sub}{t}</Shape>")
        return i

    def box(self, x, y, w, h, text='', master=None, dashed=False, fill=None):
        i = self.nid()
        m = f" Master='{master}'" if master else ''
        self.shapes.append(f"<Shape ID='{i}' Type='Shape'{m} LineStyle='3' FillStyle='3' TextStyle='3'>{cell('PinX', x)}{cell('PinY', y)}{cell('Width', w)}{cell('Height', h)}"
                           f"{cell('LocPinX', w / 2)}{cell('LocPinY', h / 2)}{cell('LinePattern', 2 if dashed else 1)}{cell('FillForegnd', fill) if fill else ''}"
                           f"{'' if master else rect_geom()}<Text>{escape(text)}</Text></Shape>")
        return i

    def conn(self, a, b, pa, pb, text='', master=2, glue=True, end_arrow=0):
        i = self.nid()
        (x1, y1), (x2, y2) = pa, pb
        m = f" Master='{master}'" if master else ''
        geo = '' if master else "<Section N='Geometry' IX='0'><Row T='MoveTo' IX='1'><Cell N='X' V='0'/><Cell N='Y' V='0'/></Row><Row T='LineTo' IX='2'><Cell N='X' V='1'/><Cell N='Y' V='1'/></Row></Section>"
        self.shapes.append(f"<Shape ID='{i}' Type='Shape'{m}>{cell('PinX', (x1 + x2) / 2)}{cell('PinY', (y1 + y2) / 2)}{cell('Width', x2 - x1)}{cell('Height', y2 - y1)}"
                           f"{cell('BeginX', x1)}{cell('BeginY', y1)}{cell('EndX', x2)}{cell('EndY', y2)}{cell('EndArrow', end_arrow)}{geo}"
                           + (f"<Text>{escape(text)}</Text>" if text else '') + '</Shape>')
        if glue:
            self.connects.append(f"<Connect FromSheet='{i}' FromCell='BeginX' FromPart='9' ToSheet='{a}' ToCell='PinX' ToPart='3'/>")
            self.connects.append(f"<Connect FromSheet='{i}' FromCell='EndX' FromPart='12' ToSheet='{b}' ToCell='PinX' ToPart='3'/>")
        return i

    def group(self, x, y, w, h, inner):
        """groupe fait à la main (sans gabarit) : inner = liste de formes en coordonnées locales"""
        i = self.nid()
        self.shapes.append(f"<Shape ID='{i}' Type='Group'>{cell('PinX', x)}{cell('PinY', y)}{cell('Width', w)}{cell('Height', h)}{cell('LocPinX', w / 2)}{cell('LocPinY', h / 2)}"
                           f"<Shapes>{''.join(inner)}</Shapes></Shape>")
        return i

    def xml(self):
        c = f"<Connects>{''.join(self.connects)}</Connects>" if self.connects else ''
        return f"{HEAD}<PageContents {NS}><Shapes>{''.join(self.shapes)}</Shapes>{c}</PageContents>"

# ---------- page 1 : siège ----------
p1 = Page()
p1.box(5.5, 8.05, 5, .5, 'Réseau du siège — Lyon')
inet = p1.dev(3, 5.5, 7.1, 'Internet', w=1.2, h=.8)
fw = p1.dev(4, 5.5, 5.95, 'FW-01', IPAddress='10.0.0.254', Manufacturer='Fortinet', ProductNumber='FortiGate 60F')
core = p1.dev(5, 5.5, 4.75, 'SW-CORE\n10.0.0.2', w=1, h=.4, Manufacturer='Cisco', ProductNumber='Catalyst 9300')
p1.box(2.5, 2.15, 4, 3.3, 'VLAN 10 — Serveurs (10.0.10.0/24)', master=14)
ad = p1.dev(6, 1.3, 2.9, 'SRV-AD01\nActive Directory', IPAddress='10.0.10.10', OperatingSystem='Windows Server 2022')
sql = p1.dev(7, 3.6, 2.9, 'SRV-SQL01', IPAddress='10.0.10.20', OperatingSystem='Windows Server 2019', MACAddress='00:15:5D:0A:14:20')
fic = p1.dev(6, 1.3, 1.45, None, IPAddress='10.0.10.30')
p1.box(1.3, .8, .9, .25, 'SRV-FIC01')  # étiquette posée sous le serveur, comme on le fait souvent dans Visio
erp = p1.box(3.6, 1.45, .9, .6, 'ERP')
p1.box(8.5, 2.15, 4, 3.3, 'VLAN 20 — Postes', dashed=True)
pc = p1.dev(8, 7.3, 2.9, 'PC-COMPTA-01\n10.0.20.21')
lap = p1.dev(9, 9.7, 2.9, 'PORTABLE-DIR')
ap = p1.dev(10, 9.7, 1.45, 'AP-ETAGE1', w=.6, h=.4)
prn = p1.dev(11, 7.3, 1.45, 'IMP-ETAGE1\n10.0.20.50')
# groupe fait à la main : un PC et son étiquette
grp_id = p1.next
pc2_inner = (f"<Shape ID='{grp_id + 1}' NameU='PC.{grp_id + 1}' Type='Group' Master='8'>{cell('PinX', .5)}{cell('PinY', .85)}{cell('Width', .75)}{cell('Height', .75)}"
             f"{cell('LocPinX', .375)}{cell('LocPinY', .375)}<Shapes><Shape ID='{grp_id + 2}' MasterShape='6'/></Shapes></Shape>")
lbl_inner = (f"<Shape ID='{grp_id + 3}' Type='Shape'>{cell('PinX', .5)}{cell('PinY', .15)}{cell('Width', 1)}{cell('Height', .25)}{cell('LocPinX', .5)}{cell('LocPinY', .125)}"
             f"<Text>PC-ACCUEIL</Text></Shape>")
p1.group(8.5, 1.3, 1, 1.25, [pc2_inner, lbl_inner])
p1.next = grp_id + 4
pc2 = grp_id + 1
p1.conn(inet, fw, (5.5, 6.7), (5.5, 6.33), 'Fibre 1 Gb/s')
p1.conn(fw, core, (5.5, 5.57), (5.5, 4.95))
for dst, pt in [(ad, (1.3, 3.28)), (sql, (3.6, 3.28)), (fic, (1.3, 1.83)), (pc, (7.3, 3.28)), (prn, (7.3, 1.83)), (ap, (9.7, 1.65)), (pc2, (8.5, 1.53))]:
    p1.conn(core, dst, (5.5, 4.55), pt)
p1.conn(core, erp, (5.5, 4.55), (3.6, 1.75), 'HTTPS', end_arrow=4)
p1.conn(ap, lap, (9.7, 1.65), (9.7, 2.52), 'Wi-Fi')
p1.conn(None, None, (3.6, 2.52), (3.6, 1.76), 'ODBC', master=None, glue=False)  # ligne simple, non collée

# ---------- page 2 : agence ----------
p2 = Page()
wan = p2.dev(3, 2, 6, 'Réseau MPLS opérateur', w=1.4, h=.9)
r = p2.dev(12, 5, 6, 'R-GRE', IPAddress='10.1.0.1', Manufacturer='Cisco', ProductNumber='ISR 1111')
sw = p2.dev(5, 5, 4.5, 'SW-GRE', w=1, h=.4)
a = p2.dev(8, 4, 3, 'PC-GRE-01')
b = p2.dev(8, 6, 3, 'PC-GRE-02')
p2.conn(r, wan, (4.6, 6), (2.7, 6), 'Lien MPLS 100 Mb/s', master=13)
p2.conn(r, sw, (5, 5.6), (5, 4.7))
p2.conn(sw, a, (5, 4.3), (4, 3.38))
p2.conn(sw, b, (5, 4.3), (6, 3.38))

# ---------- arrière-plan (ignoré à l'import) ----------
bg = Page()
bg.box(5.5, .3, 6, .3, 'Confidentiel — document fictif')

PAGES = [('Siège Lyon', p1, False), ('Agence Grenoble', p2, False), ('Fond', bg, True)]
PAGE_SHEET = f"<PageSheet>{cell('PageWidth', 11)}{cell('PageHeight', 8.5)}</PageSheet>"

files = {}
ct = ['<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>',
      '<Override PartName="/visio/document.xml" ContentType="application/vnd.ms-visio.drawing.main+xml"/>',
      '<Override PartName="/visio/masters/masters.xml" ContentType="application/vnd.ms-visio.masters+xml"/>',
      '<Override PartName="/visio/pages/pages.xml" ContentType="application/vnd.ms-visio.pages+xml"/>']
files['_rels/.rels'] = ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
                        f'<Relationship Id="rId1" Type="{REL_NS}document" Target="visio/document.xml"/></Relationships>')
files['visio/document.xml'] = (f"{HEAD}<VisioDocument {NS}><DocumentSettings TopPage='0' DefaultTextStyle='3' DefaultLineStyle='3' DefaultFillStyle='3'/>"
                               "<Colors/><FaceNames/><StyleSheets><StyleSheet ID='0' NameU='No Style' Name='No Style'/>"
                               "<StyleSheet ID='3' NameU='Normal' Name='Normal' LineStyle='0' FillStyle='0' TextStyle='0'/></StyleSheets></VisioDocument>")
files['visio/_rels/document.xml.rels'] = ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
                                          f'<Relationship Id="rId1" Type="{REL_NS}masters" Target="masters/masters.xml"/><Relationship Id="rId2" Type="{REL_NS}pages" Target="pages/pages.xml"/></Relationships>')
mrels, mlist = [], []
for k, (mid, nameu, name, kind) in enumerate(MASTERS, 1):
    files[f'visio/masters/master{k}.xml'] = master_xml(kind)
    ct.append(f'<Override PartName="/visio/masters/master{k}.xml" ContentType="application/vnd.ms-visio.master+xml"/>')
    mrels.append(f'<Relationship Id="rId{k}" Type="{REL_NS}master" Target="master{k}.xml"/>')
    mlist.append(f"<Master ID='{mid}' NameU={quoteattr(nameu)} Name={quoteattr(name)}><Rel r:id='rId{k}'/></Master>")
files['visio/masters/masters.xml'] = f"{HEAD}<Masters {NS}>{''.join(mlist)}</Masters>"
files['visio/masters/_rels/masters.xml.rels'] = ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
                                                 + ''.join(mrels) + '</Relationships>')
prels, plist = [], []
for k, (name, pg, background) in enumerate(PAGES, 1):
    files[f'visio/pages/page{k}.xml'] = pg.xml()
    ct.append(f'<Override PartName="/visio/pages/page{k}.xml" ContentType="application/vnd.ms-visio.page+xml"/>')
    prels.append(f'<Relationship Id="rId{k}" Type="{REL_NS}page" Target="page{k}.xml"/>')
    bgattr = " Background='1'" if background else (" BackPage='2'" if k <= 2 else '')
    plist.append(f"<Page ID='{k - 1}' NameU={quoteattr(name)} Name={quoteattr(name)}{bgattr}>{PAGE_SHEET}<Rel r:id='rId{k}'/></Page>")
files['visio/pages/pages.xml'] = f"{HEAD}<Pages {NS}>{''.join(plist)}</Pages>"
files['visio/pages/_rels/pages.xml.rels'] = ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
                                             + ''.join(prels) + '</Relationships>')
files['[Content_Types].xml'] = ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
                                + ''.join(ct) + '</Types>')

with zipfile.ZipFile(OUT, 'w', zipfile.ZIP_DEFLATED) as z:
    for name in ['[Content_Types].xml'] + [n for n in files if n != '[Content_Types].xml']:
        zi = zipfile.ZipInfo(name, (2026, 1, 1, 0, 0, 0))
        zi.compress_type = zipfile.ZIP_DEFLATED
        z.writestr(zi, files[name])
print('écrit :', os.path.relpath(OUT, ROOT))
