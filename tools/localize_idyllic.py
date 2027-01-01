from functools import lru_cache
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont

paper = '#fff4d8'
ink = '#342928'
red = '#ad302a'
blue = '#1a5582'
green = '#246451'
gold = '#ffce60'
navy = '#233447'

prop_tiles = {32:4, 33:5, 36:8, 42:13, 44:15, 45:16, 46:17, 94:41, 100:44,
              129:53, 130:54, 131:55, 132:56, 133:57, 134:58, 136:60, 142:61,
              147:62, 153:64, 174:73, 182:84, 183:87, 186:90, 187:91, 188:92,
              189:93, 194:95}

@lru_cache(maxsize=4)
def font(face):
    return ImageFont.truetype(str(Path('C:/Windows/Fonts') / face), 136)

def localize(index, image):
    if index not in prop_tiles and index != 148:
        return image
    canvas = image.resize((1000,1000), Image.Resampling.LANCZOS)

    def panel(rect, text, bg=paper, fg=ink, rotation=0, vertical=False, border=False, face='msyhbd.ttc'):
        left, top, right, bottom = (value*2 for value in rect)
        width, height = right-left, bottom-top
        if rotation % 180:
            width, height = height, width
        sign = Image.new('RGBA', (width,height), bg)
        if border:
            inset = max(2, min(width,height)//18)
            ImageDraw.Draw(sign).rectangle((inset,inset,width-1-inset,height-1-inset),outline=fg,width=max(1,inset//2))
        if text:
            lettering = '\n'.join(text) if vertical else text
            mask = Image.new('L',(max(1,len(text))*154, 164*(len(text) if vertical else 1)))
            draw = ImageDraw.Draw(mask)
            draw.multiline_text((4,-2),lettering,font=font(face),spacing=0,fill=255,align='center')
            mask = mask.crop(mask.getbbox())
            factor = min((.78 if border else .88)*width/mask.width,(.74 if border else .82)*height/mask.height)
            mask=mask.resize((max(1,round(mask.width*factor)),max(1,round(mask.height*factor))),Image.Resampling.LANCZOS)
            x0, y0 = (width-mask.width)//2,(height-mask.height)//2
            sign.paste(fg,(x0,y0,x0+mask.width,y0+mask.height),mask)
        if rotation:
            sign = sign.rotate(rotation,expand=True)
        canvas.paste(sign,(left,top))

    if index in (129,130):
        panel((0,0,500,500),'',red if index==129 else gold)
    elif index in (44,45,46):
        back,front={44:('#794223',paper),45:(paper,ink),46:('#223954',paper)}[index]
        panel((0,0,500,500),'',back)
        for col,row,char in [(1,0,'手'),(0,1,'工'),(0,2,'拉'),(1,2,'面'),(1,1,'馆')] if index==44 else (
                [(0,2,'小'),(1,2,'酒'),(1,1,'馆')] if index==45 else [(1,0,'炭'),(0,1,'烤'),(0,2,'鳗'),(1,2,'鱼'),(1,1,'饭')]):
            panel((col*167+26,row*167+22,col*167+143,row*167+142),char,back,front,90 if (col,row)==(1,1) else 0,face='simkai.ttf')
    elif index == 131:
        for box,street,angle in [((60,6,244,70),'松林路',0),((9,189,73,350),'小桥街',90),
                ((89,185,151,354),'星光大道',90),((172,184,235,354),'星光大道',-90),
                ((429,275,491,439),'松林路',90),((60,427,244,490),'小桥街',180)]:
            panel(box,street,'#fff9e9',blue,angle)
    elif index == 132:
        panel((0,0,112,110),'','#b6babc')
        for points,angle in [([(151,491),(213,399),(274,491)],-119), ([(228,401),(340,401),(284,495)],-119)]:
            points=[(x*2,y*2) for x,y in points]
            draw=ImageDraw.Draw(canvas)
            draw.polygon(points,fill=red,outline=paper,width=4)
            cx,cy=(sum(pair[axis] for pair in points)//3 for axis in range(2))
            mark=Image.new('RGBA',(124,124))
            ImageDraw.Draw(mark).text((62,62),'停',fill=paper,font=ImageFont.truetype('C:/Windows/Fonts/msyhbd.ttc',80),anchor='mm')
            mark=mark.rotate(angle,Image.Resampling.BICUBIC)
            canvas.paste(mark,(cx-62,cy-62),mark)
    elif index == 133:
        panel((70,197,102,367),'限行区域','#f3f3ec',ink,90)
        panel((117,199,171,279),'禁停',paper,red,90)
        panel((145,293,173,372),'出租车',blue,paper,90)
        panel((378,160,424,278),'限速','#fffdfa',ink,90)
        panel((373,421,495,465),'人行横道',blue,paper)
    elif index == 134:
        panel((32,29,120,166),'禁止通行','white',ink,90)
        panel((257,18,309,177),'停车等候',red,paper,90)
        panel((327,16,484,81),'小心列车','#e6bd47',ink,180)
    elif index == 136:
        for left,top,right,bottom,angle in [(17,45,98,106,90),(17,106,99,158,90),(17,158,98,211,90),
                (17,211,99,265,-90),(17,265,107,316,90),(124,365,210,419,90),(210,365,291,427,-90)]:
            panel((left,top,right,bottom),'中餐',red,paper,angle,True)
        panel((110,266,185,310),'茶点',blue,paper,180)
        panel((110,324,190,361),'茶点',blue,paper,180)
        panel((134,180,188,261),'咖啡',ink,paper,0,True)
        panel((286,287,336,364),'咖啡',ink,paper,0,True)
    elif index == 142:
        for rect,label,angle,bg,fg in [
            ((6,54,142,98),'美妆店',90,'#16748b',paper),((6,98,144,143),'回转寿司',-90,ink,gold),
            ((18,143,149,188),'中餐馆',-90,red,paper),((148,89,282,134),'美妆店',-90,'#16748b',paper),
            ((148,134,284,180),'回转寿司',90,ink,gold),((169,180,301,225),'中餐馆',90,red,paper),
            ((28,230,168,276),'星光影城',90,'#d9ac40',navy),((28,276,168,321),'星光影城',90,'#d9ac40',navy),
            ((168,226,302,245),'',0,paper,red),((168,245,302,286),'小酒馆',-90,paper,red),
            ((168,286,302,332),'小酒馆',90,paper,red),
            ((307,337,355,476),'欢唱厅',0,blue,paper),((355,337,400,476),'欢唱厅',0,blue,paper)]:
            panel(rect,label,bg,fg,angle,True)
    elif index in (147,148):
        panel((25,110,179,158),'星光快餐',ink,gold,180,border=True)
        panel((40,284,106,476),'海鲜小馆',paper,navy,-90,face='simkai.ttf')
        panel((170,288,352,350),'乌冬面','#fff6e4',ink,180,face='simkai.ttf')
        panel((402,150,478,317),'',blue)
        panel((403,183,477,310),'便利店',blue,paper,-90)
        panel((338,20,454,58),'咖啡馆',ink,paper)
    elif index == 153:
        panel((0,0,500,500),'',paper)
        for rect,label,angle,bg in [
            ((0,7,69,92),'茶饮',-90,red),((234,2,327,94),'出口',90,navy),((332,46,425,139),'入口',90,navy),
            ((426,52,496,139),'取款',90,red),((426,167,491,248),'营业中',0,green),
            ((254,139,424,253),'请戴口罩',180,blue),((254,253,434,373),'诚聘店员',0,green),
            ((250,373,439,500),'请勿吸烟',180,red),((0,94,123,498),'现做饭团',90,ink),
            ((125,96,248,500),'冰镇饮品',90,green)]:
            panel(rect,label,bg,paper,angle,border=True)
    elif index==174:
        panel((275,215,386,253),'湖畔站',paper,navy,180)
    elif index==182:
        panel((102,21,360,108),'当心触电','#e1c641',ink,90,True)
        panel((128,244,380,337),'星球邮局',green,paper,90,True)
        panel((26,344,500,390),'松林路派出所',navy,paper,90,True)
        panel((26,390,500,440),'松林路派出所',navy,paper,-90,True)
        panel((26,440,500,500),'请勿触碰',red,paper,-90,True)
    elif index==194:
        panel((1,99,32,204),'请勿乱扔',blue,paper,90)
        panel((117,351,272,389),'禁止停车',red,paper)
        panel((109,394,149,496),'禁止入内','#ddd9cd',ink,0,True)
    elif index==32:
        panel((18,8,106,199),'小酒馆',paper,'#8b481a',0,True,True)
        panel((80,276,285,397),'小酒馆',paper,'#8b481a',90,True,True)
        panel((105,132,140,201),'拉面','#9d5e20',paper,90)
        panel((330,270,369,343),'寿司',green,paper,90)
    elif index==33:
        panel((184,133,226,233),'拉面',ink,paper,90)
        panel((185,247,333,350),'今日推荐',ink,paper,90,border=True)
        panel((336,215,438,268),'鲜香咖喱',ink,paper,180)
        panel((336,321,438,347),'特价',ink,paper,180)
    elif index==94:
        for rect,label,angle,bg,fg in [
            ((240,103,360,149),'小酒馆',-90,paper,ink),((20,166,137,224),'饭店',-90,'#b24d25',ink),
            ((130,250,251,325),'饭店',-90,'#b24d25',ink),((263,302,393,374),'拉面',-90,red,paper),
            ((263,374,393,433),'拉面',-90,red,paper),((396,295,443,432),'小酒馆',180,paper,ink),
            ((164,442,306,488),'面馆',90,red,ink),((311,435,454,494),'小酒馆',-90,red,ink)]:
            panel(rect,label,bg,fg,angle,True,face='simkai.ttf')
    elif index==36:
        panel((24,80,161,136),'气泡水','#a8c5da',navy,180)
        panel((276,296,326,423),'气泡水','#aac7d6',navy,-90)
        panel((106,213,203,448),'绿茶','#788f2c',paper,-90)
    elif index==42:
        panel((104,224,138,287),'消防',red,paper,0,True)
        panel((416,319,487,342),'消防',red,paper,180)
        panel((411,390,487,404),'消防',red,paper,180)
    elif index==100:
        panel((4,87,91,152),'邮政',red,paper,180)
        panel((290,109,372,165),'投信口',navy,paper)
        panel((190,192,215,207),'信',paper,ink)
        panel((370,230,394,260),'信',paper,ink)
    elif index in (183,186,187,188,189):
        base={183:'#b3741a',186:'#ab1b22',187:'#849e31',188:'#233760',189:'#f3f3ed'}[index]
        panel((361,19,415,64),'冷饮',blue,paper)
        panel((1,57,141,98),'冰镇饮料',base,ink if index==189 else paper,180)
        panel((11,128,49,145),'投币',base,ink if index==189 else paper,180)
        panel((11,167,44,182),'取货',paper,ink,180)
    return canvas

def legacy_props(atlas,output):
    legacy=Image.open(output/'props-atlas-v1.png').convert('RGBA')
    for new,old in prop_tiles.items():
        x0=new%16*256+8
        y0=new//16*256+8
        tile=atlas.crop((x0,y0,x0+240,y0+240)).resize((256,256),Image.Resampling.LANCZOS)
        padded=np.pad(np.asarray(tile),((8,8),(8,8),(0,0)),mode='wrap')
        legacy.paste(Image.fromarray(padded),(old%15*272,old//15*272))
    legacy.save(output/'props-atlas-cn-v1.webp',quality=93,method=4)
