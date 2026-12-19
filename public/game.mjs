import {createRace, stepRace, standings, raceResults, useItem, retireRacer, IDLE_RETIRE_AFTER, TRACK_LENGTH, LAPS, CURRENT_COURSE,
  selectCourse as selectTrack} from './track.mjs';
import {createRenderer, viewLayout} from './render.mjs';

const STEP=1/60, SLOWMO=.32;
const ITEM_ICONS={turbo:'🍄',snowball:'❄️',banana:'🍌',star:'⭐',storm:'⚡',shield:'🛡️',bigsnow:'⛄'};
function element(parent,tag,cls,style,text='') {
  const node=document.createElement(tag);
  node.className=cls; node.style.cssText=style; node.textContent=text;
  parent.append(node);
  return node;
}
function makeHud(hud,race) {
  hud.replaceChildren();
  if(!race.humans.length) return [];
  const views=viewLayout(race.humans.length),compact=race.humans.length>=4;
  const root=element(hud,'div','hud-split',
    'position:absolute;inset:0;display:grid;grid-template-columns:repeat(12,minmax(0,1fr));'+
    'grid-template-rows:repeat('+views[0].rows+',minmax(0,1fr));pointer-events:none;'+
    'font:800 clamp(9px,1.3vw,17px)/1.15 system-ui,sans-serif;color:#fff4d8;'+
    'font-variant-numeric:tabular-nums;text-shadow:0 2px 3px #183344;');
  root.setAttribute('aria-hidden','true');
  return race.humans.map((r,i)=>{
    const v=views[i];
    const bottom=v.row===v.rows;
    const menuOnRight=bottom && v.col+v.span===7;
    const menuOnLeft=bottom && v.col===7;
    const tile=element(root,'div','hud-view',
      'position:relative;min-width:0;min-height:0;overflow:hidden;border-right:1px solid #d4e5cf77;'+
      'border-bottom:1px solid #d4e5cf77;box-sizing:border-box;grid-column:'+v.col+' / span '+v.span+';grid-row:'+v.row+';');
    const panel=element(tile,'div','hud-panel',
      'position:absolute;top:3%;left:3%;display:flex;align-items:center;gap:.55em;max-width:94%;'+
      'padding:.35em .6em;border-radius:.5em;background:#173747d9;border-top:3px solid #ff735e;box-sizing:border-box;');
    panel.style.borderTopColor=r.color;
    const number=element(panel,'b','hud-number',
      'flex:none;display:inline-grid;place-items:center;min-width:1.55em;padding:.1em .2em;border-radius:.32em;color:#122a34;',
      String(r.number));
    number.style.backgroundColor=r.color;
    element(panel,'span','hud-name','overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:9ch;color:#fff1ce;',r.name);
    const place=element(panel,'b','hud-place','white-space:nowrap;color:#ffe089;');
    const lap=element(panel,'span','hud-lap','white-space:nowrap;');
    const item=element(panel,'span','hud-item','display:none;font-size:1.22em;line-height:1;');
    const speed=element(tile,'div','hud-speed',
      'position:absolute;right:'+(menuOnRight?'max(3%, 2.45rem)':'3%')+';bottom:4%;'+
      'padding:.25em .48em;border-radius:.45em;background:#173747d9;'+
      'font-size:'+(compact?'1.08em':'1.55em')+';white-space:nowrap;');
    const value=element(speed,'b','hud-speed-value','');
    element(speed,'small','hud-speed-unit','font-size:.52em;margin-left:.23em;color:#e3ddbd;','km/h');
    const status=element(tile,'div','hud-status',
      'position:absolute;left:'+(menuOnLeft?'max(3%, 2.45rem)':'3%')+';bottom:4%;max-width:56%;'+
      'padding:.35em .55em;border-radius:.45em;'+
      'background:#173747d9;white-space:nowrap;overflow:hidden;');
    const bar=element(status,'div','hud-charge',
      'height:.25em;margin-top:.25em;background:#426074;border-radius:1em;overflow:hidden;');
    const fill=element(bar,'div','hud-charge-fill',
      'height:100%;background:#76e3ef;transform-origin:left center;');
    const label=element(status,'span','hud-status-label','');
    const countdown=element(tile,'div','hud-countdown',
      'position:absolute;left:50%;top:46%;transform:translate(-50%,-50%);font-size:'+
      (compact?'clamp(28px,4.6vw,68px);':'clamp(28px,6vw,88px);')+
      'font-weight:950;color:#ffe29a;text-shadow:0 3px 0 #29485a,0 5px 12px #163448;');
    return {place,lap,value,status,bar,fill,label,countdown,item};
  });
}
function updateHud(views,race) {
  if(!views.length) return;
  const order=standings(race);
  const count=race.countdown>0?String(Math.ceil(race.countdown)):race.elapsed<.75?'VIA!':'';
  for(let i=0;i<race.humans.length;i++) {
    const r=race.humans[i],v=views[i];
    v.place.textContent=r.retired?'—':(order.indexOf(r)+1)+'º';
    v.lap.textContent=r.retired?'Ritirato':r.finishTime!==null?'Traguardo':
      'Giro '+Math.min(LAPS,Math.max(1,Math.floor(Math.max(0,r.s)/TRACK_LENGTH)+1))+'/'+LAPS;
    v.value.textContent=String(Math.round(r.speed*3.6));
    const status=r.retired?'':r.finishTime!==null?'TRAGUARDO':
      r.idleFor>=IDLE_RETIRE_AFTER-10?'RITIRO TRA '+Math.ceil(IDLE_RETIRE_AFTER-r.idleFor)+' s':
      r.spin>0?'GIRI!':r.slowed>0?'TEMPESTA':r.star>0?'STELLA':
      r.shield>0?'SCUDO':r.boost>0?'BOOST':r.drifting?'DERAPATA':r.lostFor>0?'SCOLLEGATO':r.item?'2× TOCCA DERAPARE':'';
    v.status.style.display=status?'block':'none';
    v.label.textContent=status;
    v.bar.style.display=r.drifting?'block':'none';
    v.fill.style.transform='scaleX('+r.charge/1.6+')';
    v.fill.style.background=r.charge>=.5?'#ffd36f':'#76e3ef';
    v.item.textContent=r.item?ITEM_ICONS[r.item]||'':'';
    v.item.style.display=v.item.textContent?'inline-block':'none';
    v.countdown.style.display=count?'block':'none';
    v.countdown.textContent=count;
  }
}
export function createGame({canvas,hud,onFinish}) {
  const renderer=createRenderer(canvas),inputs=new Map();
  let mode='stopped',quality='balanced',preference='auto',race=null,views=[],raf=0,last=0,drawAt=0,lastDraw=0,hudAt=0,acc=0,previewTime=0,cine=null,finalResult=null;
  let paused=false;
  let sampleTime=0,sampleFrames=0,sampleCost=0;
  function useQuality(value) {
    if(value===quality) return;
    quality=value; drawAt=0; renderer.setQuality(value);
  }
  function resetQuality() {
    sampleTime=sampleFrames=sampleCost=0;
    useQuality(preference==='auto' ? (mode==='race' && race?.humans.length>=7?'eco':'balanced') : preference);
  }
  function schedule() { if(!raf && !paused) raf=requestAnimationFrame(frame); }
  function resetClock() { last=drawAt=lastDraw=hudAt=acc=0; }
  function clearCinematic() { cine=null; hud.classList.remove('cinematic'); }
  function setPaused(value) {
    if(mode!=='race' || paused===value) return;
    paused=value;
    last=drawAt=lastDraw=hudAt=0;
    sampleTime=sampleFrames=sampleCost=0;
    if(paused) {
      if(raf) cancelAnimationFrame(raf);
      raf=0;
      for(const input of inputs.values()) {
        input.steer=input.gas=input.drift=input.item=0;
        input._itemLatch=input._driftHeld=false;
        input._lastTap=undefined;
        input._driftTime=0;
      }
    } else schedule();
  }
  function handleItemInputs(dt) {
    if(!race) return;
    for (const [id,v] of inputs) {
      const r=race.humans.find(x=>x.id===id&&!x.retired);
      if(!r) continue;
      if(v.item&&!v._itemLatch) { useItem(race,r); v._itemLatch=true; v._lastTap=undefined; }
      else if(!v.item) v._itemLatch=false;
      if(v.drift) { v._driftTime=(v._driftTime||0)+dt; v._driftHeld=true; }
      else if(v._driftHeld) {
        const held=v._driftTime||0, released=race.elapsed;
        v._driftHeld=false; v._driftTime=0;
        if(held<.22) {
          // Doppio tocco breve su Derapare = usa l'oggetto; un tocco singolo non fa nulla.
          if(v._lastTap!==undefined&&released>v._lastTap&&released-v._lastTap<=.45) {
            useItem(race,r); v._lastTap=undefined;
          } else v._lastTap=released;
        } else v._lastTap=undefined;
      }
    }
  }
  function startCinematic() {
    const order=standings(race);
    const humans=order.filter(r=>!r.bot&&!r.retired);
    const finished=humans.filter(r=>r.finishTime!==null);
    const focus=finished.length?finished:humans.length?humans:order.filter(r=>!r.retired);
    if(!focus.length) focus.push(order[0]);
    const focuses=focus.map(r=>race.racers.indexOf(r));
    const segDur=focuses.length===1?5.2:Math.max(1.05,Math.min(1.75,6.6/focuses.length));
    cine={t:0,duration:segDur*focuses.length,segDur,focuses};
    hud.classList.add('cinematic');
  }
  function cineView() {
    if(!cine) return null;
    const seg=Math.min(cine.focuses.length-1,Math.floor(cine.t/cine.segDur));
    return {focus:cine.focuses[seg],segT:cine.t-seg*cine.segDur,segDur:cine.segDur,t:cine.t};
  }
  function frame(now) {
    raf=0;
    if(paused || (mode!=='race' && mode!=='preview')) return;
    const dt=last?Math.min(.1,Math.max(0,(now-last)/1000)):0;
    last=now;
    if(mode==='race') {
      if(cine) {
        cine.t+=dt;
        acc+=dt*SLOWMO;
        while(acc>=STEP) { stepRace(race,STEP,inputs); acc-=STEP; }
      } else {
        handleItemInputs(dt);
        acc+=dt;
        while(acc>=STEP && !race.done) { stepRace(race,STEP,inputs); acc-=STEP; }
        if(race.done) {
          finalResult=raceResults(race);
          startCinematic();
        }
      }
    } else previewTime+=dt;
    if(mode==='race' && cine && cine.t>=cine.duration) {
      const result=finalResult;
      clearCinematic();
      mode='ended';
      if(onFinish) onFinish(result);
      return;
    }
    const interval=mode==='preview'||quality==='eco'?1000/30:1000/60;
    if(!drawAt || now-drawAt>=interval-.6) {
      const gap=lastDraw?now-lastDraw:0, began=performance.now();
      renderer.draw(mode==='race'?race:null,mode==='race'?race.elapsed:previewTime,lastDraw?Math.min(.1,(now-lastDraw)/1000):0,cine?cineView():null);
      if(mode==='race' && preference==='auto' && quality==='balanced') {
        if(gap>500 || document.hidden) sampleTime=sampleFrames=sampleCost=0;
        else if(gap>0) {
          sampleTime+=gap; sampleFrames++; sampleCost+=performance.now()-began;
          if(sampleTime>=2500) {
            if(sampleTime/sampleFrames>21.5 || sampleCost/sampleFrames>14.5) useQuality('eco');
            sampleTime=sampleFrames=sampleCost=0;
          }
        }
      }
      drawAt=!drawAt||now-drawAt>interval*2?now:drawAt+interval;
      lastDraw=now;
    }
    if(mode==='race' && !cine && (!hudAt || now-hudAt>=95 || race.done)) {
      updateHud(views,race); hudAt=now;
    }
    if(mode==='race' || mode==='preview') schedule();
  }
  return {
    selectCourse(id) {
      const previous=CURRENT_COURSE,selected=selectTrack(id);
      mode='stopped'; if(raf) cancelAnimationFrame(raf);
      paused=false;
      raf=0; race=null; views=[]; inputs.clear(); hud.replaceChildren(); clearCinematic(); resetClock();
      if(previous!==selected) renderer.rebuildCourse();
      return selected;
    },
    start(slots) {
      const next=createRace(slots);
      inputs.clear(); race=next; finalResult=null; views=makeHud(hud,race); clearCinematic();
      mode='race'; paused=false; resetQuality(); resetClock(); updateHud(views,race); schedule();
    },
    preview() {
      inputs.clear(); race=null; views=[]; hud.replaceChildren(); clearCinematic();
      mode='preview'; paused=false; previewTime=0; resetQuality(); resetClock(); schedule();
    },
    setInput(id,input) {
      if(id==null) return;
      let v=inputs.get(id);
      if(!v) { v={}; inputs.set(id,v); }
      v.connected=!!input?.connected;
      const driving=v.connected&&!paused;
      v.steer=driving?Math.max(-1,Math.min(1,Number(input.steer)||0)):0;
      v.gas=driving&&!!input.gas; v.drift=driving&&!!input.drift; v.item=driving&&!!input.item;
      if(!v.connected) {
        v._itemLatch=false; v._lastTap=undefined; v._driftHeld=false; v._driftTime=0;
      }
    },
    setPaused,
    retire(id) {
      if(!retireRacer(race,id)) return false;
      updateHud(views,race);
      return true;
    },
    finishRace() {
      if(mode!=='race' || race.done) return false;
      race.done=true;
      setPaused(false);
      return true;
    },
    setQuality(value) {
      if(!['auto','eco','balanced','high'].includes(value) || value===preference) return;
      preference=value; resetQuality();
    },
    stop() {
      mode='stopped'; if(raf) cancelAnimationFrame(raf);
      paused=false;
      raf=0; race=null; views=[]; inputs.clear(); hud.replaceChildren(); clearCinematic(); resetClock();
    }
  };
}
