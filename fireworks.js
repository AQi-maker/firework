(() => {
  'use strict';
  const canvas = document.getElementById('sky');
  const ctx = canvas.getContext('2d');
  const shellButtons = [...document.querySelectorAll('#choices button')];
  const play = document.getElementById('autoplay');
  const sound = document.getElementById('sound');
  const PI = Math.PI, TAU = PI * 2, sin = Math.sin, cos = Math.cos;
  const clamp = (x,lo=0,hi=1) => x < lo ? lo : x > hi ? hi : x;
  const random = (lo, hi) => lo + Math.random() * (hi - lo);
  const pick = a => a[(Math.random()*a.length)|0];
  const reduced = matchMedia('(prefers-reduced-motion:reduce)').matches;
  let w, h, horizon, unit, density, portrait, compact, scale;
  let now = 0, last = 0, auto = !reduced, paused = false, raf = 0, next = 1.12, step = 0;
  let kind = 'gold', lastTouch = -10, storm = [], stars = [], ripples = [];
  const colors = ['#ffd17c','#ff972f','#ff5a75','#ff7ac0','#bb84ff','#7baaff','#59f7eb','#fff4cd','#fff8f2','#76cdff','#b5ff85'];
  const tones = {
    gold:[0,1,7], heart:[2,3,7], saturn:[6,5,4,9],
    peony:[3,4,5,6,0,2]
  };
  const flare = [], haze = [], flicker = [];
  function sprite(size) {
    const el = document.createElement('canvas');
    el.width = el.height = size;
    return el;
  }
  // Pre-render the luminous cores. The physical stars and their trails are drawn separately.
  function texture(color, type) {
    const size = type === 1 ? 192 : 60, r = size/2;
    const img = sprite(size), b = img.getContext('2d');
    let grad = b.createRadialGradient(r,r,0,r,r,r);
    const stops = type === 1
      ? [[0,color+'eb'],[.23,color+'85'],[.6,color+'25'],[1,color+'00']]
      : [[0,'#fff'],[.07,'#ffffef'],[.15,color],[.26,color+'82'],[.53,color+'28'],[1,color+'00']];
    for (const [p,c] of stops) grad.addColorStop(p,c);
    b.fillStyle = grad; b.fillRect(0,0,size,size);
    if (type === 2) {
      b.fillStyle = '#fffcea';
      b.translate(r,r);
      for (let i=0; i<4; i++) {
        b.rotate(PI/2); b.beginPath(); b.moveTo(-2,0); b.lineTo(0,r); b.lineTo(2,0); b.fill();
      }
    }
    return img;
  }
  colors.forEach(c => { flare.push(texture(c,0)); haze.push(texture(c,1)); flicker.push(texture(c,2)); });
  function drawTex(g,img,x,y,d,a) {
    if (a < .005 || d < .25) return;
    g.globalAlpha = a > 1 ? 1 : a;
    g.drawImage(img,x-d/2,y-d/2,d,d);
  }
  function heart(t) {
    return [sin(t)**3, .11-(13*cos(t)-5*cos(2*t)-2*cos(3*t)-cos(4*t))/16];
  }
  function orbit(t) {
    const x = cos(t), y = sin(t)*.255;
    return [.942*x+.336*y, -.336*x+.942*y];
  }
  // Small previews use the same geometry and colors as the full-size shells.
  function icon(button) {
    const k = button.dataset.kind, g = button.querySelector('canvas').getContext('2d');
    const N = k==='gold'?34:k==='heart'?72:k==='saturn'?118:42;
    g.translate(90,k==='heart'?84:90);
    g.globalCompositeOperation = 'lighter';
    for (let i=0;i<N;i++) {
      let t=i*TAU/N, r=60+9*sin(i*2.662), j=tones[k][i%tones[k].length];
      let x=r*cos(t), y=r*sin(t), inner=.06, bright=1;
      if (k==='heart') {
        [x,y] = heart(t); x*=59; y*=59; inner=.77; j=i%3?2:3;
      }
      if (k==='saturn') {
        if (i<72) {
          [x,y] = orbit(i*TAU/72); x*=73; y*=73; inner=.91; j=i%3?4:9;
        } else {
          const a=i*2.4; x=cos(a)*r*.56; y=sin(a)*r*.56; j=i%4?6:5;
        }
      }
      if (k==='peony') j=[2,0,6,4,3,5][Math.floor(i/7)];
      g.strokeStyle=colors[j]; g.lineWidth=k==='gold'?2.3:1.8;
      g.globalAlpha=inner>.7?.48:.84;
      g.beginPath(); g.moveTo(x*inner,y*inner);
      const bend = k==='gold' ? (10+8*sin(i*4.2)) : 0;
      g.quadraticCurveTo(x*.72,y*.72-bend,x,y); g.stroke();
      drawTex(g,flare[j],x,y,k==='heart'?24:19,bright);
      if (!(i%3)) drawTex(g,flicker[j],x*1.14,y*1.14,11,.94);
      if (inner < .5) drawTex(g,flare[j],x*.64,y*.64,12,.9);
    }
    if (k!=='heart') drawTex(g,flare[7],0,0,44,1);
  }
  shellButtons.forEach(icon);

  // No media requests. The brief launch and thunder sounds use filtered noise.
  let audio = null, master = null, noise = null, audible = false, lastBoom = -1;
  function rumble(delay, duration, startHz, endHz, strength, type='lowpass') {
    if (!audible || paused || document.hidden || !audio) return;
    const time = audio.currentTime + delay;
    const src = audio.createBufferSource(), filter = audio.createBiquadFilter(), vol = audio.createGain();
    src.buffer = noise; filter.type=type;
    filter.frequency.setValueAtTime(startHz,time);
    filter.frequency.exponentialRampToValueAtTime(endHz,time+duration);
    filter.Q.value = type==='bandpass'?4:.62;
    vol.gain.setValueAtTime(.001,time);
    vol.gain.linearRampToValueAtTime(strength,time+.009);
    vol.gain.exponentialRampToValueAtTime(.0005,time+duration);
    src.connect(filter); filter.connect(vol); vol.connect(master);
    src.start(time,random(0,.35),duration);
  }
  function boom(size) {
    if (!audible || !audio || now-lastBoom < .11) return;
    lastBoom = now;
    const amp = clamp(size,.4,1.15);
    rumble(.025,1.74,270,55,1.28*amp);
    rumble(.018,.42,2000,120,.31*amp);
    rumble(.23,1.25,190,60,.38*amp);
    for(let i=0;i<13;i++) rumble(random(.28,1.1),random(.045,.16),3800,950,.047*amp,'bandpass');
  }
  function syncSound() {
    if (master) master.gain.setTargetAtTime(audible && !paused && !document.hidden ? .51 : 0,audio.currentTime,.025);
    sound.setAttribute('aria-pressed',String(audible));
    sound.title = audible ? '关闭音效' : '开启音效';
    sound.setAttribute('aria-label',sound.title);
  }
  function notice(text) { document.dispatchEvent(new CustomEvent('fire:notice',{detail:text})); }
  sound.onclick = async () => {
    try {
      if (!audio) {
        const Audio = window.AudioContext || window.webkitAudioContext;
        audio = new Audio(); master = audio.createGain();
        const compressor = audio.createDynamicsCompressor();
        master.connect(compressor); compressor.connect(audio.destination);
        noise=audio.createBuffer(1,Math.ceil(audio.sampleRate*2.4),audio.sampleRate);
        const data = noise.getChannelData(0);
        for (let i=0;i<data.length;i++) data[i]=random(-1,1);
      }
      if (audio.state!=='running') await audio.resume();
      audible = !audible; syncSound();
      if (audible) { manual(.52,.32); }
    } catch { audible = false; syncSound(); notice('当前浏览器不支持音效'); }
  };

  function resize() {
    const oldW = w, oldH = h, oldUnit=unit;
    w=canvas.clientWidth; h=canvas.clientHeight;
    if (!w || !h) return;
    portrait=w/h < .82; compact=w < 650;
    horizon = h*(w<=660?.88:.91)*.786;
    unit = Math.min(w*.352,h*.245);
    scale = clamp(unit/170,.78,1.32);
    density = Math.min(devicePixelRatio||1,compact?2.35:2,Math.sqrt(2900000/(w*h)));
    canvas.width=Math.round(w*density); canvas.height=Math.round(h*density);
    ctx.setTransform(density,0,0,density,0,0);
    ctx.lineCap='round'; ctx.lineJoin='round';
    if(oldW && oldH) for (const f of storm) {
      f.x *= w/oldW; f.y *= h/oldH; f.sx *= w/oldW; f.r *= unit/oldUnit;
    }
    stars=Array.from({length:Math.min(245,Math.round(w*h/4850)+31)},()=>({
      x:Math.random()*w,y:Math.random()*h*.62,size:random(1.7,5.4),a:random(0,TAU),v:random(.55,1.4)
    }));
    ripples=Array.from({length:100},(_,i) => ({
      y:(i/100)**1.1, offset:Math.sin(i*543.34), shift:Math.cos(i*75.68),
      len:random(.02,.28), p:random(0,TAU), speed:random(2,5.2)
    }));
  }

  // Samples of a lightly irregular sphere projected toward the viewer.
  function shellStyle(k) {
    const points = [];
    const rich = !compact || storm.length < 4;
    const mul = rich ? 1 : .74;
    const rotation=random(0,TAU), warm=pick([0,0,7]), accent=pick([5,4,2,3,6]);
    const spectrum=pick([[2,3,4,5,6,0],[9,4,3,2,0,6],[3,2,3,4,5,9]]);
    function point(dx,dy,color,life,trail,weight=1,gravity=.128,depth=0) {
      points.push({dx,dy,color,life,trail,weight,gravity,depth,seed:random(0,TAU),glint:Math.random() < .12,
        speed:random(1.87,2.38),flash:random(8,18),delay:random(0,.04),swirl:random(-.025,.025)});
    }
    function globe(total, radius, scatter, base, life, hang, tail, strength, starMode=false) {
      const n=Math.round(total*mul);
      for (let i=0;i<n;i++) {
        const z=1-2*(i+.5)/n;
        const a=i*2.399963+rotation+random(-.046,.046);
        const plane = starMode ? random(.91,1.02) : Math.sqrt(1-z*z);
        const d=radius*plane*random(1-scatter,1+scatter)/(1-.075*z);
        const color=Array.isArray(base) ? base[Math.floor((a%TAU)/TAU*base.length)] : typeof base==='function' ? base(i) : base;
        point(d*cos(a),d*sin(a),color,life*random(.75,1.18),tail*random(.62,1.15),
          strength*random(.54,1.13),hang*random(.68,1.28),z);
      }
    }
    if (k==='gold') {
      globe(124,1.04,.115,() => pick([0,0,7,0,1]),2.33,.165,.85,1.03);
      globe(52,.77,.18,() => pick([7,0,1]),1.73,.194,.54,.85);
      globe(58,.515,.12,() => pick([1,0,7]),1.16,.147,.34,.85);
      globe(24,.29,.23,accent,.94,.125,.17,.9);
    } else if (k==='heart') {
      for (let i=0;i<Math.round(122*mul);i++) {
        const t=TAU*i/Math.round(122*mul);
        const [x,y]=heart(t);
        const d=random(.965,1.035);
        point(x*d,(y-.19)*d,pick([2,3,2,3]),random(1.72,2.24),random(.125,.33),random(.95,1.32),random(.052,.07));
        const p=points[points.length-1];
        p.speed=2.42; p.swirl*=.18;
        if (i%2===0) point(x*.79,(y-.19)*.79,pick([2,7,3]),random(1.23,1.82),.2,.77,.058);
      }
      globe(38,.43,.12,() => pick([3,0,2]),1.15,.1,.33,.74);
      globe(41,1.17,.14,7,1.58,.12,.11,.54,true);
    } else if (k==='saturn') {
      globe(111,.62,.07,() => pick([6,6,9,5,6]),1.74,.093,.44,1);
      globe(46,.355,.18,() => pick([5,4,8]),1.4,.118,.33,.86);
      const n = Math.round(136*mul);
      for(let i=0;i<n;i++) {
        const t=i*TAU/n, [x,y]=orbit(t);
        const d=random(1.01,1.055);
        point(x*d,y*d,pick([4,4,5,7]),random(1.48,1.91),.105,1.15,.09);
        const p=points[points.length-1];
        p.speed=2.15; p.swirl*=.14;
        if(!(i%3)) point(x*1.15,y*1.15,9,random(1.36,1.8),.12,.77,.09);
      }
    } else {
      globe(97,1.02,.04,spectrum,1.86,.119,.49,1.22,true);
      globe(123,.9,.105,spectrum,1.85,.133,.46,1);
      globe(75,.62,.135,() => pick([3,4,5,6,9]),1.53,.111,.315,.965);
      globe(41,.335,.2,warm,1.22,.124,.29,1.05);
    }
    return points;
  }
  function launch(x,y,k,sz=1,delay=0,age=0,touch=false) {
    const flight=touch ? .36 : random(.67,.99);
    const px=x*w, py=y*h, r=unit*sz;
    const tint=k==='peony'?pick([2,3,4,6]):tones[k][0];
    const start=now+delay-(age>0?flight+age:0);
    if (storm.length>=9) storm.shift();
    storm.push({x:px,y:py,sx:clamp(px+random(-.38,.38)*r,w*.06,w*.94),r,k,tint,flight,start,
      phase:random(0,TAU),pts:null,started:age>0,popped:age>0,hit:touch});
  }
  function manual(x,y) {
    if (now-lastTouch < .085 && !reduced) return;
    lastTouch=now;
    const a=clamp(x,.045,.955), b=clamp(y,.08,.625);
    launch(a,b,kind,random(.78,1.05),0,0,true);
    next=now+3.05;
    wake();
  }
  function startScene() {
    if (reduced) {
      launch(.39,.31,kind,.92,0,.82);
      launch(.71,.4,'peony',.56,0,.63);
      return;
    }
    launch(portrait?.36:.38,portrait?.282:.326,kind,portrait?.91:1.04,0,.69);
    launch(portrait?.73:.684,portrait?.447:.407,kind==='peony'?'gold':'peony',portrait?.635:.76,0,.46);
    launch(portrait?.62:.563,portrait?.209:.222,'saturn',.51,.04);
  }
  function choreograph() {
    const at=(x,y,k,s,d=0)=>launch(x,y,k,s,d);
    const pad=portrait?.19:.105;
    switch (step++%8) {
      case 0: at(.26,.42,'peony',.63); at(.55,.292,'gold',1.03,.48); next=now+1.91; break;
      case 1: at(.5,.32,'heart',.95); next=now+2.08; break;
      case 2: at(.72,.325,'saturn',.79); at(.27,.359,'gold',.82,.27); next=now+1.73; break;
      case 3: at(.49,.266,'peony',1.09); at(pad+.014,.485,'gold',.46,.22); at(.985-pad,.495,'gold',.45,.29); next=now+2.05; break;
      case 4: at(.33,.289,'saturn',.87); at(.688,.417,'peony',.66,.54); next=now+1.84; break;
      case 5: at(.376,.361,'gold',.88); at(.665,.291,'heart',.72,.48); next=now+2; break;
      case 6: at(.5,.294,'gold',1.13); next=now+1.43; break;
      default: at(pad+.055,.32,'peony',.665); at(.94-pad,.37,'saturn',.635,.15); at(.49,.39,'gold',.74,.68); next=now+2.24;
    }
  }

  function reflection(f,amount,t) {
    const x=f.x, r=f.r, c=f.tint, top=horizon, depth=h*.145;
    if (amount < .008 || reduced) return;
    ctx.globalAlpha=.235*amount;
    ctx.drawImage(haze[c],x-r*.91,top-r*.17,r*1.82,depth+r*.18);
    ctx.fillStyle=colors[c];
    for (let i=0;i<ripples.length;i++) {
      const b=ripples[i], u=b.y, wave=sin(b.p+t*b.speed+f.phase);
      const sway=.52*b.offset+.095*wave;
      const width=r*b.len*(.32+.68*u);
      ctx.globalAlpha = .31*amount*(1-u)*(.64+.36*wave);
      ctx.fillRect(x+r*sway*(.6+u*.85)-width*.5,top+depth*u,width,.55+u*.8);
    }
  }
  function rocket(f,t) {
    const progress=t/f.flight, a=clamp(progress);
    const reach=1-(1-a)**1.59;
    const x=f.sx+(f.x-f.sx)*reach+sin(PI*a)*sin(11*a+f.phase)*1.1;
    const y=horizon+(f.y-horizon)*reach;
    const tints=f.k==='gold'?0:f.tint;
    if (!f.started) {
      f.started=true;
      rumble(0,f.flight*.82,750,2050,.15,'bandpass');
    }
    if(f.hit) {
      const rr=(1-a)*12+3;
      ctx.strokeStyle=colors[tints]; ctx.lineWidth=1;
      ctx.globalAlpha=(1-a)*.86; ctx.beginPath(); ctx.arc(f.x,f.y,rr,0,TAU); ctx.stroke();
      drawTex(ctx,flicker[tints],f.x,f.y,(1-a)*17,1-a);
    }
    for (let i=1;i<=35;i++) {
      const q = i/36, before=a-q*.295;
      if (before<0) break;
      const v=1-(1-before)**1.59;
      const xx=f.sx+(f.x-f.sx)*v+sin(PI*before)*sin(11*before+f.phase)*1.1;
      const yy=horizon+(f.y-horizon)*v;
      const offset=sin(81*i+f.phase+now*7)*q*6;
      drawTex(ctx,flare[i%3?0:tints],xx+offset,yy,(1-q*.74)*9*scale,.92*(1-q));
    }
    drawTex(ctx,haze[tints],x,y,41*scale,.5);
    drawTex(ctx,flicker[7],x,y,22*scale,1);
    drawTex(ctx,flare[0],x,y,13*scale,1);
    drawTex(ctx,haze[0],f.sx,horizon,87*scale,.44*(1-a));
  }
  // Position along each trail is sampled at earlier times using quadratic gravity and exponential drag.
  function burst(f,t,quality) {
    if (!f.pts) f.pts=shellStyle(f.k);
    if(!f.popped) {f.popped=true;boom(f.r/unit);}
    const r=f.r, x=f.x, y=f.y;
    const bloom=clamp(t*4.6)*clamp(1.45-t*.69);
    const flash=Math.exp(-8.8*t);
    const halo=r*(.58+2.3*(1-Math.exp(-2.2*t)));
    const golden=f.k==='gold';
    drawTex(ctx,haze[f.tint],x,y,halo,bloom*(golden?.157:.21));
    drawTex(ctx,haze[f.tint],x,y,r*1.76,flash*.82);
    drawTex(ctx,flare[7],x,y,r*1.01,flash*.98);
    drawTex(ctx,flicker[7],x,y,r*.4,Math.exp(-4.6*t));
    reflection(f,clamp(.89*bloom+flash),t);
    let n=0;
    const thin=quality===0;
    const size=scale*(.7+.32*clamp(r/unit,0,1.2));
    for (const p of f.pts) {
      n++;
      if(thin && n%3===0) continue;
      const age = t-p.delay;
      if(age<0 || age>p.life) continue;
      const u=age/p.life;
      const fade=clamp((1-u)*2.28);
      const speed=p.speed, grav=p.gravity, dx=p.dx, dy=p.dy;
      const radial=1-Math.exp(-speed*age);
      const drift=p.swirl*age+age*age*.012;
      const xx=x+(dx*radial+drift)*r;
      const yy=y+(dy*radial+grav*age*age)*r;
      const weight=p.weight*size*(1+p.depth*.145);
      const glimmer=sin(p.seed+age*p.flash);
      const spark=glimmer*glimmer*glimmer*glimmer;
      const alpha=clamp(fade*(.84+Math.min(1,u*1.65)*(.41*spark-.13)));
      const seg=Math.min(age*.88,p.trail*(.39+Math.min(1,age*.91)));
      const count=thin?2:golden && quality>1?5:3;
      ctx.strokeStyle=colors[p.color];
      let lx=xx, ly=yy;
      for(let i=1;i<=count;i++) {
        const q=i/count, a=age-q*seg;
        const dist=1-Math.exp(-speed*a);
        const px=x+(dx*dist+(p.swirl+.012*a)*a)*r;
        const py=y+(dy*dist+grav*a*a)*r;
        ctx.lineWidth=Math.max(.38,weight*(1.35-q*.72));
        ctx.globalAlpha=alpha*(1.02-.92*q)*.91;
        ctx.beginPath();ctx.moveTo(lx,ly);ctx.lineTo(px,py);ctx.stroke();
        if (quality>0 && (golden || p.glint || (n+i)%4===0)) {
          const a2=sin(i*9.7+p.seed+age*14);
          drawTex(ctx,flare[golden?0:p.color],px+q*3.5*a2,py+q*age*4.4,weight*(3+3.4*a2*a2),alpha*(.65+.34*a2));
        }
        lx=px; ly=py;
      }
      const diameter=weight*(7.8+spark*5.4+3*(1-u));
      if(p.glint && spark>.68 && !thin)
        drawTex(ctx,flicker[p.color],xx,yy,diameter*1.8,alpha*.9);
      drawTex(ctx,flare[p.color],xx,yy,diameter,alpha);
      if(weight>.71 && !thin) drawTex(ctx,flare[p.color],xx,yy,diameter*2.55,alpha*.23);
      if (golden && quality>0 && u>.42 && n%3===0) {
        for (let i=0;i<3;i++) {
          const s=sin(i*22+p.seed+age*2);
          const a=age-.14*(i+1), d=1-Math.exp(-speed*a);
          const x1=x+r*(dx*d+(p.swirl+.012*a)*a+.021*s);
          const y1=y+r*(dy*d+grav*a*a+.017*(i+1)*age);
          drawTex(ctx,flare[7],x1,y1,weight*(3+5*s*s),alpha*(.6+s*.35));
        }
      }
    }
  }
  function render(quality) {
    ctx.clearRect(0,0,w,h);
    ctx.globalCompositeOperation='lighter';
    for(const a of stars) {
      const g=(sin(a.a+now*a.v)+1)*.5;
      drawTex(ctx,a.size>5?flicker[8]:flare[9],a.x,a.y,a.size*(.86+g*.54),.26+g*.65);
    }
    for (let i=storm.length-1;i>=0;i--) {
      const f=storm[i];
      if (now>f.start+f.flight+2.85) storm.splice(i,1);
    }
    const busy=storm.length>6;
    for(const f of storm) {
      const t=now-f.start;
      if(t<0) continue;
      if(t<f.flight) rocket(f,t);
      else burst(f,t-f.flight,busy?0:quality);
    }
    ctx.globalAlpha=1;
  }

  let cost=12;
  function frame(time) {
    raf=0;
    if (paused || document.hidden) return;
    const elapsed=last ? Math.max(0,time-last) : 0;
    last=time;
    now+=Math.min(elapsed,80)/1000;
    if (elapsed && elapsed<150) cost = .93*cost+.07*elapsed;
    if (auto && now>=next) choreograph();
    render(cost>45?0:cost>26?1:2);
    if (auto || storm.length) wake();
    else last=0;
  }
  function wake() {
    if(!raf && !paused && !document.hidden) raf=requestAnimationFrame(frame);
  }
  function hold(state) {
    paused=state; last=0; syncSound();
    if(!paused) wake();
  }
  function state() {
    play.title = auto?'暂停自动燃放':'开启自动燃放';
    play.setAttribute('aria-label',play.title);
    play.setAttribute('aria-pressed',String(auto));
  }
  function select(k,preview=true) {
    if(!Object.prototype.hasOwnProperty.call(tones,k)) return;
    kind=k;
    shellButtons.forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.kind===kind)));
    if (preview) {lastTouch=-10; manual(.5,.326);}
  }
  function celebrate() {
    storm.length=0;
    launch(.5,.312,kind,1);
    if(!reduced) {
      launch(.225,.465,'gold',.46,.17);
      launch(.775,.465,'gold',.46,.21);
    }
    next=now+2.9;wake();
  }
  play.onclick=()=>{
    auto=!auto;
    if (auto) {next=now+.05;wake();}
    else { storm=storm.filter(f=>f.start<=now); notice('已暂停自动燃放，仍可点按夜空'); }
    state();
  };
  shellButtons.forEach(b=>b.onclick=()=>select(b.dataset.kind));
  const tap=(x,y)=>manual(x/w,y/h);
  if(window.PointerEvent) {
    canvas.addEventListener('pointerdown',e=>{
      if(e.button===0) tap(e.clientX,e.clientY);
    });
  } else {
    canvas.addEventListener('touchstart',e=>{
      e.preventDefault();
      const p=e.changedTouches[0];tap(p.clientX,p.clientY);
    },{passive:false});
    canvas.addEventListener('click',e=>tap(e.clientX,e.clientY));
  }
  canvas.onkeydown=e=>{
    if(e.key==='Enter'||e.key===' ') {e.preventDefault();manual(random(.23,.77),random(.24,.43));}
  };
  document.addEventListener('visibilitychange',()=>{last=0;syncSound();wake();});
  window.addEventListener('resize',()=>{ resize();render(1); });
  window.fireShow={select,get kind(){return kind;},hold,celebrate};
  state();
  resize();
  // Defer the opening volley until the optional wish and shell choice have been read.
  function opening(){
    startScene(); render(2); if(!reduced) wake();
  }
  if (document.readyState==='complete') opening();
  else document.addEventListener('DOMContentLoaded',opening,{once:true});
})();
