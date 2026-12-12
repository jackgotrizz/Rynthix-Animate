const canvas=document.getElementById('canvas');
const ctx=canvas.getContext('2d');
let frames=[null];let current=0,drawing=false;
function save(){frames[current]=canvas.toDataURL();renderTimeline();}
function load(){ctx.clearRect(0,0,canvas.width,canvas.height);if(frames[current]){let i=new Image();i.onload=()=>ctx.drawImage(i,0,0);i.src=frames[current];}}
function renderTimeline(){const t=document.getElementById('timeline');t.innerHTML='';frames.forEach((f,i)=>{const d=document.createElement('div');d.className='frame'+(i===current?' active':'');d.textContent='Frame '+(i+1);d.onclick=()=>{save();current=i;load();update();};t.appendChild(d);});update();}
function update(){document.getElementById('status').textContent=`Frame ${current+1} / ${frames.length}`;}
canvas.addEventListener('mousedown',()=>drawing=true);
canvas.addEventListener('mouseup',()=>{drawing=false;ctx.beginPath();save();});
canvas.addEventListener('mousemove',e=>{if(!drawing)return;const r=canvas.getBoundingClientRect();ctx.lineWidth=2;ctx.lineCap='round';ctx.lineTo(e.clientX-r.left,e.clientY-r.top);ctx.stroke();ctx.beginPath();ctx.moveTo(e.clientX-r.left,e.clientY-r.top);});
document.getElementById('newFrame').onclick=()=>{save();frames.push(null);current=frames.length-1;ctx.clearRect(0,0,canvas.width,canvas.height);renderTimeline();};
document.getElementById('prevFrame').onclick=()=>{if(current>0){save();current--;load();renderTimeline();}};
document.getElementById('nextFrame').onclick=()=>{if(current<frames.length-1){save();current++;load();renderTimeline();}};
document.getElementById('clear').onclick=()=>{ctx.clearRect(0,0,canvas.width,canvas.height);save();};
document.getElementById('play').onclick=()=>{let i=0;const imgs=[...frames];const p=setInterval(()=>{ctx.clearRect(0,0,canvas.width,canvas.height);if(imgs[i]){let im=new Image();im.onload=()=>ctx.drawImage(im,0,0);im.src=imgs[i];}i++;if(i>=imgs.length){clearInterval(p);load();}},250);};
renderTimeline();
