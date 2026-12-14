#!/usr/bin/env python3
"""Fabrique exemples/schema-visio-fictif.vsdx : un dessin Visio fictif, construit comme ceux qu'enregistre Visio
(archive OPC, gabarits réseau groupés avec leurs données de forme, connecteurs dynamiques collés, conteneur,
groupe fait à la main, ligne non collée, page d'arrière-plan). Sert d'exemple et aux tests de l'import Visio,
et s'ouvre dans Microsoft Visio : document.xml (styles) et theme1.xml viennent d'un dessin vierge enregistré
par Visio (gabarit/), chaque page est reliée aux gabarits qu'elle utilise, comme Visio l'exige.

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
            v = cell('Value', values[key]) if key in values else cell('Value', 0, 'No Formula')  # Visio note ainsi une donnée jamais remplie
            rows += f"<Row N='{key}'>{v}<Cell N='Label' V={quoteattr(label)}/>{cell('Type', 0)}{cell('Invisible', 0)}</Row>"
    if defaults:  # champ caché des gabarits réseau de Visio
        rows += f"<Row N='ShapeClass'>{cell('Value', 'Equipment')}<Cell N='Label' V='ShapeClass'/>{cell('Type', 0)}{cell('Invisible', 1)}</Row>"
    return f"<Section N='Property'>{rows}</Section>" if rows else ''

# gabarits, comme dans les gabarits « Réseau » de Visio : forme de tête groupée (ID 5) avec une sous-forme (ID 6)
MASTERS = [  # (ID, NameU, Name affiché, type)
    (2, 'Dynamic connector', 'Connecteur dynamique', 'connector'), (3, 'Cloud', 'Nuage', 'net'), (4, 'Firewall', 'Pare-feu', 'net'),
    (5, 'Switch', 'Commutateur', 'net'), (6, 'Server', 'Serveur', 'net'), (7, 'Database server', 'Serveur de base de données', 'net'),
    (8, 'PC', 'PC', 'net'), (9, 'Laptop computer', 'Ordinateur portable', 'net'), (10, 'Wireless access point', "Point d'accès sans fil", 'net'),
    (11, 'Printer', 'Imprimante', 'net'), (12, 'Router', 'Routeur', 'net'), (13, 'Comm-link', 'Liaison de communication', 'connector'),
    (14, 'Container 1', 'Conteneur 1', 'container'),
]

FILL = {3: '#BFDBFE', 4: '#FCA5A5', 5: '#86EFAC', 6: '#93C5FD', 7: '#C4B5FD', 8: '#E2E8F0', 9: '#E2E8F0', 10: '#A5F3FC', 11: '#F1F5F9', 12: '#67E8F9'}

def txt_cells(tx, ty, tw, th, lx, ly):
    """bloc de texte de la forme (position et taille, en coordonnées locales)"""
    return f"{cell('TxtPinX', tx)}{cell('TxtPinY', ty)}{cell('TxtWidth', tw)}{cell('TxtHeight', th)}{cell('TxtLocPinX', lx)}{cell('TxtLocPinY', ly)}{cell('TxtAngle', 0)}"

def sub_cells(w, h, inh=False):
    """sous-forme dessinée : elle suit la taille du groupe, comme dans les gabarits de Visio.
    Dans le gabarit, formules vers la forme de tête (Sheet.5) ; sur la page, valeurs calculées et formules héritées (F='Inh')"""
    f = (lambda x: 'Inh') if inh else (lambda x: x)
    return (f"{cell('PinX', w / 2, f('Sheet.5!Width*0.5'))}{cell('PinY', h / 2, f('Sheet.5!Height*0.5'))}{cell('Width', w, f('Sheet.5!Width'))}{cell('Height', h, f('Sheet.5!Height'))}"
            f"{cell('LocPinX', w / 2, f('Width*0.5'))}{cell('LocPinY', h / 2, f('Height*0.5'))}")

def master_xml(kind, mid=0):
    if kind == 'connector':
        sh = (f"<Shape ID='5' Type='Shape' LineStyle='3' FillStyle='3' TextStyle='3'>{cell('PinX', 1.18)}{cell('PinY', 1.18)}{cell('Width', 1.18)}{cell('Height', -1.18)}"
              f"{cell('LocPinX', .59)}{cell('LocPinY', -.59)}{cell('BeginX', .59)}{cell('BeginY', 1.77)}{cell('EndX', 1.77)}{cell('EndY', .59)}{cell('ObjType', 2)}{cell('BeginArrow', 0)}{cell('EndArrow', 0)}{cell('LinePattern', 1)}</Shape>")
    elif kind == 'container':
        sh = (f"<Shape ID='5' Type='Shape' LineStyle='3' FillStyle='3' TextStyle='3'>{cell('PinX', 2)}{cell('PinY', 1.5)}{cell('Width', 4)}{cell('Height', 3)}{cell('LocPinX', 2)}{cell('LocPinY', 1.5)}"
              f"{cell('FillForegnd', '#ffffff')}<Section N='User'><Row N='msvStructureType'>{cell('Value', 'Container', '\"Container\"')}</Row></Section>{rect_geom()}</Shape>")
    else:
        sh = (f"<Shape ID='5' Type='Group' LineStyle='3' FillStyle='3' TextStyle='3'>{cell('PinX', .5)}{cell('PinY', .5)}{cell('Width', .75)}{cell('Height', .75)}"
              f"{cell('LocPinX', .375)}{cell('LocPinY', .375)}{txt_cells(.375, 0, 1.6, .45, .8, .45)}{props({}, True)}<Shapes><Shape ID='6' Type='Shape' LineStyle='3' FillStyle='3' TextStyle='3'>"
              f"{sub_cells(.75, .75)}{cell('FillForegnd', FILL.get(mid, '#E2E8F0'))}{cell('FillPattern', 1)}{rect_geom()}</Shape></Shapes></Shape>")
    return f"{HEAD}<MasterContents {NS}><Shapes>{sh}</Shapes></MasterContents>"

# nom de l'équipement : sous la forme, ou à côté quand des liaisons arrivent par-dessous
# (le texte est centré dans son bloc : à côté de la forme, le bloc prend la largeur du texte pour rester collé)
TW = lambda t: round(.3 + .09 * max([len(l) for l in (t or '').split('\n')] + [1]), 3)
TXT = {'dessous': lambda w, h, t: txt_cells(w / 2, 0, 1.6, .45, .8, .45),
       'droite': lambda w, h, t: txt_cells(w + .06, h / 2, TW(t), .45, 0, .225),
       'gauche': lambda w, h, t: txt_cells(-.06, h / 2, TW(t), .45, TW(t), .225),
       'dessus': lambda w, h, t: txt_cells(w / 2, h + .02, 1.6, .3, .8, 0)}

class Page:
    def __init__(self):
        self.shapes, self.connects, self.next, self.masters = [], [], 1, set()

    def nid(self):
        self.next += 1
        return self.next - 1

    def dev(self, master, x, y, text=None, w=.75, h=.75, lab='dessous', **pv):
        self.masters.add(master)
        i = self.nid()
        sub = f"<Shapes><Shape ID='{self.nid()}' Type='Shape' MasterShape='6'>{sub_cells(w, h, True)}</Shape></Shapes>"
        t = f"<Text>{escape(text)}</Text>" if text else ''
        self.shapes.append(f"<Shape ID='{i}' NameU='{escape(dict((m[0], m[1]) for m in MASTERS)[master])}.{i}' Type='Group' Master='{master}'>{cell('PinX', x)}{cell('PinY', y)}"
                           f"{cell('Width', w)}{cell('Height', h)}{cell('LocPinX', w / 2)}{cell('LocPinY', h / 2)}{TXT[lab](w, h, text)}{props(pv)}{t}{sub}</Shape>")
        return i

    def box(self, x, y, w, h, text='', master=None, dashed=False, fill=None):
        i = self.nid()
        if master: self.masters.add(master)
        m = f" Master='{master}'" if master else ''
        self.shapes.append(f"<Shape ID='{i}' Type='Shape'{m} LineStyle='3' FillStyle='3' TextStyle='3'>{cell('PinX', x)}{cell('PinY', y)}{cell('Width', w)}{cell('Height', h)}"
                           f"{cell('LocPinX', w / 2)}{cell('LocPinY', h / 2)}{txt_cells(w / 2, h - .05, w, .35, w / 2, .35) if w > 2 else ''}{cell('LinePattern', 2 if dashed else 1)}{cell('FillForegnd', fill) if fill else ''}"
                           f"{'' if master else rect_geom()}<Text>{escape(text)}</Text></Shape>")
        return i

    def conn(self, a, b, pa, pb, text='', master=2, glue=True, end_arrow=0):
        i = self.nid()
        if master: self.masters.add(master)
        (x1, y1), (x2, y2) = pa, pb
        m = f" Master='{master}'" if master else ''
        geo = f"<Section N='Geometry' IX='0'><Row T='MoveTo' IX='1'><Cell N='X' V='0'/><Cell N='Y' V='0'/></Row><Row T='LineTo' IX='2'><Cell N='X' V='{x2 - x1}'/><Cell N='Y' V='{y2 - y1}'/></Row></Section>"
        w, h = x2 - x1, y2 - y1
        tw = round(.08 + .075 * len(text), 3)  # bloc de texte à la taille du texte : il reste collé au trait (le texte est centré dans son bloc)
        self.shapes.append(f"<Shape ID='{i}' Type='Shape'{m} LineStyle='7' FillStyle='7' TextStyle='7'>{cell('PinX', (x1 + x2) / 2)}{cell('PinY', (y1 + y2) / 2)}{cell('Width', w)}{cell('Height', h)}"
                           f"{cell('LocPinX', w / 2)}{cell('LocPinY', h / 2)}{txt_cells(w / 2 + .06, h / 2, tw, .22, 0, .11) if abs(h) > abs(w) else txt_cells(w / 2, h / 2 + .04, tw, .22, tw / 2, 0)}{cell('BeginX', x1)}{cell('BeginY', y1)}{cell('EndX', x2)}{cell('EndY', y2)}{cell('EndArrow', end_arrow)}{cell('LinePattern', 2 if 'Wi-Fi' in text else 1)}{geo}"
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
inet = p1.dev(3, 5.5, 7.1, 'Internet', w=1.2, h=.8, lab='droite')
fw = p1.dev(4, 5.5, 5.95, 'FW-01', lab='droite', IPAddress='10.0.0.254', Manufacturer='Fortinet', ProductNumber='FortiGate 60F')
core = p1.dev(5, 5.5, 4.75, 'SW-CORE\n10.0.0.2', w=1, h=.4, lab='droite', Manufacturer='Cisco', ProductNumber='Catalyst 9300')
p1.box(2.5, 2.15, 4, 3.3, 'VLAN 10 — Serveurs (10.0.10.0/24)', master=14)
ad = p1.dev(6, 1.3, 2.9, 'SRV-AD01\nActive Directory', IPAddress='10.0.10.10', OperatingSystem='Windows Server 2022')
sql = p1.dev(7, 3.6, 2.9, 'SRV-SQL01', IPAddress='10.0.10.20', OperatingSystem='Windows Server 2019', MACAddress='00:15:5D:0A:14:20')
fic = p1.dev(6, 1.3, 1.45, None, IPAddress='10.0.10.30')
p1.box(1.3, .8, .9, .25, 'SRV-FIC01')  # étiquette posée sous le serveur, comme on le fait souvent dans Visio
erp = p1.box(3.6, 1.45, .9, .6, 'ERP')
p1.box(8.5, 2.15, 4, 3.3, 'VLAN 20 — Postes', dashed=True)
pc = p1.dev(8, 7.3, 2.9, 'PC-COMPTA-01\n10.0.20.21')
lap = p1.dev(9, 9.7, 2.9, 'PORTABLE-DIR', lab='dessus')
ap = p1.dev(10, 9.7, 1.45, 'AP-ETAGE1', w=.6, h=.4)
prn = p1.dev(11, 7.3, 1.45, 'IMP-ETAGE1\n10.0.20.50')
# groupe fait à la main : un PC et son étiquette
grp_id = p1.next
pc2_inner = (f"<Shape ID='{grp_id + 1}' NameU='PC.{grp_id + 1}' Type='Group' Master='8'>{cell('PinX', .5)}{cell('PinY', .85)}{cell('Width', .75)}{cell('Height', .75)}"
             f"{cell('LocPinX', .375)}{cell('LocPinY', .375)}{txt_cells(.375, 0, 1.6, .45, .8, .45)}<Shapes><Shape ID='{grp_id + 2}' Type='Shape' MasterShape='6'>{sub_cells(.75, .75, True)}</Shape></Shapes></Shape>")
lbl_inner = (f"<Shape ID='{grp_id + 3}' Type='Shape'>{cell('PinX', .5)}{cell('PinY', .15)}{cell('Width', 1)}{cell('Height', .25)}{cell('LocPinX', .5)}{cell('LocPinY', .125)}"
             f"<Text>PC-ACCUEIL</Text></Shape>")
p1.group(8.5, 1.3, 1, 1.25, [pc2_inner, lbl_inner])
p1.masters.add(8)
p1.next = grp_id + 4
pc2 = grp_id + 1
p1.conn(inet, fw, (5.5, 6.7), (5.5, 6.33), 'Fibre 1 Gb/s')
p1.conn(fw, core, (5.5, 5.57), (5.5, 4.95))
p1.conn(core, fic, (5.0, 4.75), (1.68, 1.8))
for dst, pt in [(ad, (1.3, 3.28)), (sql, (3.6, 3.28)), (pc, (7.3, 3.28)), (prn, (7.3, 1.83)), (ap, (9.7, 1.65)), (pc2, (8.5, 1.9))]:
    p1.conn(core, dst, (5.5, 4.55), pt)
p1.conn(core, erp, (5.5, 4.55), (3.6, 1.75), 'HTTPS', end_arrow=4)
p1.conn(ap, lap, (9.7, 1.65), (9.7, 2.52), 'Wi-Fi')
p1.conn(None, None, (3.6, 2.52), (3.6, 1.76), 'ODBC', master=None, glue=False)  # ligne simple, non collée

# ---------- page 2 : agence ----------
p2 = Page()
wan = p2.dev(3, 2, 6, 'Réseau MPLS opérateur', w=1.4, h=.9)
r = p2.dev(12, 5, 6, 'R-GRE', lab='droite', IPAddress='10.1.0.1', Manufacturer='Cisco', ProductNumber='ISR 1111')
sw = p2.dev(5, 5, 4.5, 'SW-GRE', w=1, h=.4, lab='droite')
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
PAGE_SHEET = (f"<PageSheet LineStyle='0' FillStyle='0' TextStyle='0'>{cell('PageWidth', 11)}{cell('PageHeight', 8.5)}{cell('ShdwOffsetX', .125)}{cell('ShdwOffsetY', -.125)}"
              f"{cell('PageScale', 1)}{cell('DrawingScale', 1)}{cell('DrawingSizeType', 0)}{cell('DrawingScaleType', 0)}{cell('InhibitSnap', 0)}{cell('UIVisibility', 0)}"
              f"{cell('ShdwType', 0)}{cell('ShdwObliqueAngle', 0)}{cell('ShdwScaleFactor', 1)}{cell('DrawingResizeType', 1)}{cell('PageShapeSplit', 1)}{cell('PrintPageOrientation', 2)}"
              "<Section N='Layer'><Row IX='0'><Cell N='Name' V='Connector'/><Cell N='Color' V='255'/><Cell N='Status' V='0'/><Cell N='Visible' V='1'/><Cell N='Print' V='1'/>"
              "<Cell N='Active' V='0'/><Cell N='Lock' V='0'/><Cell N='Snap' V='1'/><Cell N='Glue' V='1'/><Cell N='NameUniv' V='Connector'/><Cell N='ColorTrans' V='0'/></Row></Section></PageSheet>")
MASTER_SHEET = (f"<PageSheet LineStyle='0' FillStyle='0' TextStyle='0'>{cell('PageWidth', 1)}{cell('PageHeight', 1)}{cell('PageScale', 1)}{cell('DrawingScale', 1)}"
                f"{cell('DrawingSizeType', 4)}{cell('DrawingScaleType', 0)}{cell('InhibitSnap', 0)}{cell('UIVisibility', 0)}{cell('DrawingResizeType', 0)}</PageSheet>")
GABARIT = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'gabarit')
RELS = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
PKG = 'http://schemas.openxmlformats.org/'

files = {}
ct = ['<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>',
      '<Override PartName="/visio/document.xml" ContentType="application/vnd.ms-visio.drawing.main+xml"/>',
      '<Override PartName="/visio/masters/masters.xml" ContentType="application/vnd.ms-visio.masters+xml"/>',
      '<Override PartName="/visio/pages/pages.xml" ContentType="application/vnd.ms-visio.pages+xml"/>',
      '<Override PartName="/visio/windows.xml" ContentType="application/vnd.ms-visio.windows+xml"/>',
      '<Override PartName="/visio/theme/theme1.xml" ContentType="application/vnd.openxmlformats-officedocument.theme+xml"/>',
      '<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>',
      '<Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/>']
files['_rels/.rels'] = (RELS + f'<Relationship Id="rId1" Type="{REL_NS}document" Target="visio/document.xml"/>'
                        f'<Relationship Id="rId2" Type="{PKG}package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>'
                        f'<Relationship Id="rId3" Type="{PKG}officeDocument/2006/relationships/extended-properties" Target="docProps/app.xml"/></Relationships>')
files['docProps/core.xml'] = ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" '
                              'xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">'
                              '<dc:title>Schéma réseau fictif (exemple Isomesh)</dc:title><dc:creator>Isomesh</dc:creator><dc:language>fr-FR</dc:language>'
                              '<dcterms:created xsi:type="dcterms:W3CDTF">2026-01-01T00:00:00Z</dcterms:created><dcterms:modified xsi:type="dcterms:W3CDTF">2026-01-01T00:00:00Z</dcterms:modified></cp:coreProperties>')
files['docProps/app.xml'] = ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties" '
                             'xmlns:vt="http://schemas.openxmlformats.org/officeDocument/2006/docPropsVTypes"><Application>Microsoft Visio</Application><AppVersion>16.0000</AppVersion></Properties>')
files['visio/document.xml'] = open(os.path.join(GABARIT, 'document.xml'), encoding='utf-8').read()
files['visio/theme/theme1.xml'] = open(os.path.join(GABARIT, 'theme1.xml'), encoding='utf-8').read()
files['visio/windows.xml'] = (f"{HEAD}<Windows ClientWidth='1600' ClientHeight='900' {NS}><Window ID='0' WindowType='Drawing' WindowState='1073741824' WindowLeft='0' WindowTop='0' "
                              "WindowWidth='1600' WindowHeight='900' ContainerType='Page' Page='0' ViewScale='-1' ViewCenterX='5.5' ViewCenterY='4.25'><ShowRulers>1</ShowRulers>"
                              "<ShowGrid>1</ShowGrid><ShowPageBreaks>0</ShowPageBreaks><ShowGuides>1</ShowGuides><ShowConnectionPoints>0</ShowConnectionPoints><GlueSettings>9</GlueSettings>"
                              "<SnapSettings>3</SnapSettings><SnapExtensions>34</SnapExtensions><SnapAngles/><DynamicGridEnabled>1</DynamicGridEnabled><TabSplitterPos>0.5</TabSplitterPos></Window></Windows>")
files['visio/_rels/document.xml.rels'] = (RELS + f'<Relationship Id="rId1" Type="{REL_NS}masters" Target="masters/masters.xml"/><Relationship Id="rId2" Type="{REL_NS}pages" Target="pages/pages.xml"/>'
                                          f'<Relationship Id="rId3" Type="{REL_NS}windows" Target="windows.xml"/><Relationship Id="rId4" Type="{PKG}officeDocument/2006/relationships/theme" Target="theme/theme1.xml"/></Relationships>')
mrels, mlist, mfile = [], [], {}
for k, (mid, nameu, name, kind) in enumerate(MASTERS, 1):
    mfile[mid] = f'master{k}.xml'
    files[f'visio/masters/master{k}.xml'] = master_xml(kind, mid)
    ct.append(f'<Override PartName="/visio/masters/master{k}.xml" ContentType="application/vnd.ms-visio.master+xml"/>')
    mrels.append(f'<Relationship Id="rId{k}" Type="{REL_NS}master" Target="master{k}.xml"/>')
    guid = '{%08X-0000-4000-8000-%012X}' % (0x15030000 + mid, mid)
    extra = " MatchByName='1'" if kind == 'connector' else ''
    mlist.append(f"<Master ID='{mid}' NameU={quoteattr(nameu)} IsCustomNameU='1' Name={quoteattr(name)} IsCustomName='1' IconSize='1' AlignName='2'{extra} "
                 f"UniqueID='{guid}' BaseID='{guid}' PatternFlags='0' Hidden='0' MasterType='0'>{MASTER_SHEET}<Rel r:id='rId{k}'/></Master>")
files['visio/masters/masters.xml'] = f"{HEAD}<Masters {NS}>{''.join(mlist)}</Masters>"
files['visio/masters/_rels/masters.xml.rels'] = RELS + ''.join(mrels) + '</Relationships>'
prels, plist = [], []
for k, (name, pg, background) in enumerate(PAGES, 1):
    files[f'visio/pages/page{k}.xml'] = pg.xml()
    ct.append(f'<Override PartName="/visio/pages/page{k}.xml" ContentType="application/vnd.ms-visio.page+xml"/>')
    prels.append(f'<Relationship Id="rId{k}" Type="{REL_NS}page" Target="page{k}.xml"/>')
    # Visio exige une relation de la page vers chaque gabarit qu'elle utilise
    if pg.masters: files[f'visio/pages/_rels/page{k}.xml.rels'] = RELS + ''.join(
        f'<Relationship Id="rId{n}" Type="{REL_NS}master" Target="../masters/{mfile[m]}"/>' for n, m in enumerate(sorted(pg.masters), 1)) + '</Relationships>'
    bgattr = " Background='1'" if background else (" BackPage='2'" if k <= 2 else '')
    plist.append(f"<Page ID='{k - 1}' NameU={quoteattr(name)} Name={quoteattr(name)}{bgattr} ViewScale='-1' ViewCenterX='5.5' ViewCenterY='4.25'>{PAGE_SHEET}<Rel r:id='rId{k}'/></Page>")
files['visio/pages/pages.xml'] = f"{HEAD}<Pages {NS}>{''.join(plist)}</Pages>"
files['visio/pages/_rels/pages.xml.rels'] = RELS + ''.join(prels) + '</Relationships>'
files['[Content_Types].xml'] = ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
                                + ''.join(ct) + '</Types>')

with zipfile.ZipFile(OUT, 'w', zipfile.ZIP_DEFLATED) as z:
    for name in ['[Content_Types].xml'] + [n for n in files if n != '[Content_Types].xml']:
        zi = zipfile.ZipInfo(name, (2026, 1, 1, 0, 0, 0))
        zi.compress_type = zipfile.ZIP_DEFLATED
        z.writestr(zi, files[name])
print('écrit :', os.path.relpath(OUT, ROOT))
