import os
FIX=os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))),'fixtures')
import zipfile
xml='''<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE score-partwise PUBLIC "-//Recordare//DTD MusicXML 4.0 Partwise//EN" "http://www.musicxml.org/dtds/partwise.dtd">
<score-partwise version="4.0">
<work><work-title>Test Piece</work-title></work>
<part-list><score-part id="P1"><part-name>Piano</part-name></score-part></part-list>
<part id="P1">
<measure number="1">
<attributes><divisions>2</divisions><time><beats>3</beats><beat-type>4</beat-type></time><staves>2</staves></attributes>
<direction><sound tempo="100"/></direction>
<note><pitch><step>C</step><octave>4</octave></pitch><duration>2</duration><voice>1</voice><staff>1</staff><notations><technical><fingering>1</fingering></technical></notations></note>
<note><pitch><step>E</step><octave>4</octave></pitch><duration>2</duration><voice>1</voice><staff>1</staff></note>
<note><chord/><pitch><step>G</step><octave>4</octave></pitch><duration>2</duration><voice>1</voice><staff>1</staff></note>
<note><pitch><step>B</step><alter>-1</alter><octave>4</octave></pitch><duration>1</duration><voice>1</voice><staff>1</staff></note>
<note><rest/><duration>1</duration><voice>1</voice><staff>1</staff></note>
<backup><duration>6</duration></backup>
<note><pitch><step>C</step><octave>3</octave></pitch><duration>6</duration><voice>2</voice><staff>2</staff><notations><tied type="start"/></notations><tie type="start"/></note>
</measure>
<measure number="2">
<note><pitch><step>C</step><octave>3</octave></pitch><duration>2</duration><tie type="stop"/><voice>2</voice><staff>2</staff></note>
<note><pitch><step>F</step><alter>1</alter><octave>3</octave></pitch><duration>4</duration><voice>2</voice><staff>2</staff></note>
<backup><duration>6</duration></backup>
<note><grace/><pitch><step>D</step><octave>5</octave></pitch><voice>1</voice><staff>1</staff></note>
<note><pitch><step>C</step><octave>5</octave></pitch><duration>6</duration><voice>1</voice><staff>1</staff></note>
</measure>
</part></score-partwise>'''
open(os.path.join(FIX,'test.musicxml'),'w').write(xml)
with zipfile.ZipFile(os.path.join(FIX,'test.mxl'),'w',zipfile.ZIP_DEFLATED) as z:
    z.writestr('META-INF/container.xml','<?xml version="1.0"?><container><rootfiles><rootfile full-path="score.xml" media-type="application/vnd.recordare.musicxml+xml"/></rootfiles></container>')
    z.writestr('score.xml',xml.replace('Test Piece','Zipped Piece'))
