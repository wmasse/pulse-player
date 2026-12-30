// Draws the app icon (an ember star) and saves it as build/icon.ico and build/icon.png.
const { app, BrowserWindow } = require('electron');
const fs = require('fs'), path = require('path');
app.whenReady().then(async () => {
  const w = new BrowserWindow({ show: false, width: 300, height: 300 });
  await w.loadURL('data:text/html,<canvas id=c width=256 height=256></canvas>');
  const url = await w.webContents.executeJavaScript(`(()=>{const c=document.getElementById('c').getContext('2d');
    let g=c.createRadialGradient(128,128,10,128,128,128);g.addColorStop(0,'#3a1232');g.addColorStop(1,'#0b0710');
    c.fillStyle=g;c.beginPath();c.roundRect(0,0,256,256,56);c.fill();c.save();c.clip();
    c.globalCompositeOperation='lighter';
    for(let i=0;i<64;i++){const a=i/64*Math.PI*2,l=92+((i*37)%17)*2.2;c.strokeStyle='rgba(255,150,70,.5)';c.lineWidth=3;c.beginPath();c.moveTo(128+Math.cos(a)*60,128+Math.sin(a)*60);c.lineTo(128+Math.cos(a)*l,128+Math.sin(a)*l);c.stroke()}
    g=c.createRadialGradient(128,128,50,128,128,120);g.addColorStop(0,'rgba(255,170,80,.9)');g.addColorStop(1,'rgba(255,90,40,0)');c.fillStyle=g;c.fillRect(0,0,256,256);
    c.globalCompositeOperation='source-over';
    g=c.createRadialGradient(108,104,6,128,128,66);g.addColorStop(0,'#fff3c4');g.addColorStop(.45,'#ffc454');g.addColorStop(.8,'#ff6b35');g.addColorStop(1,'#b8321e');
    c.fillStyle=g;c.beginPath();c.arc(128,128,64,0,Math.PI*2);c.fill();
    c.fillStyle='rgba(120,30,20,.35)';for(const [x,y,r] of [[110,140,16],[150,112,12],[138,158,9],[96,108,8]]){c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.fill()}
    c.restore();return document.getElementById('c').toDataURL('image/png')})()`);
  const png = Buffer.from(url.split(',')[1], 'base64');
  const head = Buffer.alloc(22); head.writeUInt16LE(0, 0); head.writeUInt16LE(1, 2); head.writeUInt16LE(1, 4);
  head.writeUInt8(0, 6); head.writeUInt8(0, 7); head.writeUInt8(0, 8); head.writeUInt8(0, 9); head.writeUInt16LE(1, 10); head.writeUInt16LE(32, 12);
  head.writeUInt32LE(png.length, 14); head.writeUInt32LE(22, 18);
  fs.writeFileSync(path.join(__dirname, 'icon.ico'), Buffer.concat([head, png])); fs.writeFileSync(path.join(__dirname, 'icon.png'), png);
  app.quit();
});
