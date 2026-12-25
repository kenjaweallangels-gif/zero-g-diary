const LIMIT_DEG=10,RADIUS=70;
const fmt=(v,n=1)=>{
 if(!Number.isFinite(v))return'—';if(Math.abs(v)>=1e7)return v.toExponential(2);
 return(Math.abs(v)<.5*10**-n?0:v).toFixed(n);
};

/** The existing telemetry uses a YXZ chart in port axes. This cue shows its
 * pitch/yaw coordinates, not an Earth horizon or a docking-clearance verdict.
 * The caller retains the output; unavailable pointing angles never become zero.
 */
export function writeDockingCue(sample,out){
 out.valid=!!sample?.valid&&Number.isFinite(sample.nosePitchDeg)&&Number.isFinite(sample.noseYawDeg);
 out.x=out.y=NaN;out.offScale=false;out.limitDeg=LIMIT_DEG;
 if(!out.valid)return out;
 const x=sample.noseYawDeg/LIMIT_DEG,y=-sample.nosePitchDeg/LIMIT_DEG,r=Math.hypot(x,y),scale=r>1?1/r:1;
 out.x=x*scale;out.y=y*scale;out.offScale=r>1;return out;
}

/** Left512x310 portion of the shared physical instrument atlas. The original
 * UV islands, geometry, power owner and accepted-flight telemetry are unchanged.
 */
export function drawDockingDisplay(c,sample,cue){
 const label=(x,y,text,size=18,colour='#93b7c5')=>{c.font=`${size}px monospace`;c.fillStyle=colour;c.fillText(text,x,y);};
 c.save();c.beginPath();c.rect(12,48,488,218);c.clip();
 const x=126,y=148;
 c.strokeStyle='#234351';c.lineWidth=1.5;c.beginPath();c.arc(x,y,RADIUS,0,Math.PI*2);c.stroke();
 c.setLineDash([3,5]);c.beginPath();c.arc(x,y,RADIUS/2,0,Math.PI*2);c.stroke();c.setLineDash([]);
 c.beginPath();c.moveTo(x-RADIUS,y);c.lineTo(x+RADIUS,y);c.moveTo(x,y-RADIUS);c.lineTo(x,y+RADIUS);c.stroke();
 c.strokeStyle='#c5dbe1';c.lineWidth=2;c.beginPath();c.moveTo(x-10,y);c.lineTo(x-3,y);c.moveTo(x+3,y);c.lineTo(x+10,y);c.moveTo(x,y-10);c.lineTo(x,y-3);c.moveTo(x,y+3);c.lineTo(x,y+10);c.stroke();
 label(24,65,'НОС / УЗЕЛ · ±10°',15);
 if(cue.valid){
  const px=x+cue.x*RADIUS,py=y+cue.y*RADIUS;c.strokeStyle=cue.offScale?'#f4bb78':'#80e2d2';c.lineWidth=3;
  c.beginPath();c.arc(px,py,7,0,Math.PI*2);c.moveTo(px-17,py);c.lineTo(px-8,py);c.moveTo(px+8,py);c.lineTo(px+17,py);c.moveTo(px,py+8);c.lineTo(px,py+14);c.stroke();
  if(cue.offScale)label(57,239,'ВНЕ ШКАЛЫ',15,'#f4bb78');
 }else label(27,239,'УГЛЫ НЕДОСТУПНЫ',15,'#f4bb78');
 label(24,261,'ВВ '+fmt(sample?.valid?sample.nosePitchDeg:NaN,1)+'°  ВП '+fmt(sample?.valid?sample.noseYawDeg:NaN,1)+'°',15);
 label(238,73,'ДО УЗЛА, м',16);label(238,105,sample?.valid?fmt(sample.rangeM,3):'—',30,'#e5f3ef');
 label(238,135,'СБЛИЖЕНИЕ, м/с',16);label(238,167,sample?.valid?fmt(sample.closingMps,3):'—',30,'#e5f3ef');
 label(238,197,'КРЕН ВПРАВО, °',16);label(238,226,sample?.valid?fmt(sample.bankDeg,2):'—',26,'#e5f3ef');
 c.restore();
}
