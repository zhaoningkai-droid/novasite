"""Run with the export directory from dexin-sheets.mts. Requires reportlab."""
import json,sys
from pathlib import Path
from reportlab.pdfgen.canvas import Canvas
from reportlab.pdfbase import pdfmetrics as fm
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.lib.utils import simpleSplit
from reportlab.lib.colors import HexColor
folder=Path(sys.argv[1])
rows=json.loads((folder/'catalog.json').read_text())
font=TTFont('DX','/System/Library/Fonts/STHeiti Medium.ttc')
fm.registerFont(font)
ink='#113746'
accent='#996032'
def draw(x,y,s,size=11,color=ink,width=510):
    c.setFillColor(HexColor(color))
    c.setFont('DX',size)
    assert fm.stringWidth(s,'DX',size)<=width+1,s
    for a in s:
        if ord(a) not in font.face.charWidths: print('missing',a)
    c.drawString(x,y,s)
def wrap(x,y,s,w):
    line=''
    for a in s:
        if fm.stringWidth(line+a,'DX',11)>w-10 and a not in '，。；、）】>':
            draw(x,y,line,width=w)
            y-=18
            line=''
        line+=a
    draw(x,y,line,width=w)
    return y-18
def rule(y):
    c.setStrokeColor(HexColor('#CBD5D4'))
    c.line(42,y,553,y)
def sheet(p):
    t=p['title']
    c.setFillColor(HexColor(ink))
    c.rect(0,709,595,133,fill=1,stroke=0)
    draw(42,802,'德信古建     /     工程选材单',12,'#ECDBC3')
    draw(42,739,t,24,'#FFFFFF')
    wrap(42,679,p['summary'],510)
    y=618
    for row in p['items']:
        rule(y+18)
        draw(42,y,row['label'],11,accent,104)
        y=wrap(150,y,row['value'],403)-21
    rule(y+18)
    assert y>270,(t,y)
    hint='按坡面列出面积、坡度、檐口和脊线长度，注明主瓦颜色及配件需求。'
    for keywords,copy in [
        ('墙头帽','标出墙厚、分段长度、转角数量和两侧出挑尺寸，附墙顶剖面图。'),
        ('吻 走兽','附屋脊立面图，标明构件位置、朝向、底座尺寸、釉色和各款数量。'),
        ('砖 贴面','分区注明铺装或砌筑面积、单块尺寸、缝宽和表面处理要求。'),
        ('砖雕 花窗 影壁','附正立面和纹样参考图，注明净宽、净高、厚度、安装位置和分块要求。'),
        ('木作 石雕','按图号列明构件名称、材质、完成尺寸与件数，附接口大样和纹样照片。'),
        ('文保','附原件正反面及断面带尺照片，注明原件尺寸、缺损位置、复样数量和验收要求。')]:
        if any(k in t for k in keywords.split()):hint=copy
    draw(42,266,'询价核对',15,accent)
    wrap(42,237,hint,510)
    draw(42,192,'项目地点  ____________________     预计到货日期  ____________________')
    draw(42,155,'选定规格  ____________________     采购数量与单位  __________________')
    rule(125)
    draw(42,101,'本单供初选。下单前请核对图纸、封样、适用标准及所选型号的检测资料。',10)
    draw(42,65,'河北德信仿古建材有限公司    /    赵宁凯    15130012055    zhaomingkai@gmail.com',10)
    c.showPage()
for p in rows:
    c=Canvas(str(folder/('dexin-selection-'+p['slug']+'.pdf')),pagesize=(595,842))
    c.setTitle(p['title']+' · 德信古建选材单')
    sheet(p)
    c.save()
c=Canvas(str(folder/'dexin-catalog.pdf'),pagesize=(595,842))
c.setTitle('德信古建工程选材手册')
for p in rows:
    c.bookmarkPage(p['slug'])
    c.addOutlineEntry(p['title'],p['slug'])
    sheet(p)
c.save()
